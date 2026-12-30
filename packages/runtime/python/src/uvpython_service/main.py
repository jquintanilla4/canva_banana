from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
import http.client
import os
import socket
import tempfile
from ipaddress import ip_address
from pathlib import Path
from typing import Any, Iterator, Literal
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from uuid import UUID

from fastapi import FastAPI, File, Form, HTTPException, Request as FastAPIRequest, UploadFile, WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel, ConfigDict, Field
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import FormData, UploadFile as StarletteUploadFile
from volcenginesdkarkruntime._exceptions import ArkAPIStatusError

from uvpython_service.config import get_provider_settings as get_settings
from uvpython_service.jimeng_canvas_cli import CanvasCliError, check_canvas_login, get_canvas_catalog, get_canvas_setup_status, install_canvas_cli, start_canvas_login
from uvpython_service.jimeng_canvas_jobs import CanvasJobError, CanvasJobRequest, approve_canvas_job, cancel_canvas_job, dismiss_canvas_job, get_canvas_asset, get_canvas_job, prepare_canvas_job, prune_canvas_jobs, resume_canvas_preparation
from uvpython_service.jimeng_legacy_cli import LegacyCliLocation, list_legacy_cli_installations, remove_legacy_cli
from uvpython_service.media import get_ffprobe_status, probe_media_duration_seconds
from uvpython_service.models import JobState, is_tokenhub
from uvpython_service.tokenhub_seedance import validate_output_url, validate_configuration
from uvpython_service.models import DEFAULT_MODEL_ID, DraftFinalizationPayload, MediaInput, SeedanceJobPayload
from uvpython_service.ark_references import resolve_reference_sources
from uvpython_service.store import job_store
from uvpython_service.seedream_images import ImageGenerationUpstreamError, generate_images, read_image_form, read_image_uploads, validate_image_options
from uvpython_service.worker import DraftFinalizationNotSubmitted, DraftFinalizationUnavailable, create_draft_finalization, create_job, resume_draft_finalization, resume_last_frame_task, resume_tokenhub_job, serialize_job

@asynccontextmanager
async def _lifespan(_app: FastAPI):
    try:
        await run_in_threadpool(prune_canvas_jobs)
    except Exception:
        pass
    yield


app = FastAPI(title="Canva Banana UV Python Service", lifespan=_lifespan)
LOCAL_ACTION_HEADER_NAME = "x-canva-banana-local-action"  # Browser setup calls must opt in with a non-simple header.
DESKTOP_AUTH_TOKEN_HEADER_NAME = "x-canva-banana-desktop-token"  # Desktop requests carry the per-launch nonce here.
DESKTOP_AUTH_TOKEN_ENV_NAME = "CANVA_BANANA_DESKTOP_AUTH_TOKEN"  # Electron injects this into managed local services.
JIMENG_LOCAL_ACTION_HEADER_VALUE = "jimeng-setup"  # Shared marker for Jimeng setup mutations.
VOLCENGINE_LOCAL_ACTION_HEADER_VALUE = "volcengine-submit"  # Shared marker for Volcengine generation submits.
TRUSTED_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}  # Only same-machine frontends may trigger setup actions.
TRUSTED_DESKTOP_ORIGINS = {"null"}  # Packaged file:// Electron requests commonly send Origin: null.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Keep local frontend iteration simple.
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class _PinnedHTTPConnection(http.client.HTTPConnection):
    def __init__(self, host: str, pinned_ip: str, **kwargs: Any) -> None:
        super().__init__(host, **kwargs)
        self._pinned_ip = pinned_ip  # Connect to the already-validated DNS result.

    def connect(self) -> None:
        self.sock = self._create_connection((self._pinned_ip, self.port), self.timeout, self.source_address)
        if self._tunnel_host:
            self._tunnel()  # Preserve standard proxy-tunnel behavior if it is ever configured.


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, host: str, pinned_ip: str, **kwargs: Any) -> None:
        super().__init__(host, **kwargs)
        self._pinned_ip = pinned_ip  # Keep SNI/certificate validation on host while dialing the checked IP.

    def connect(self) -> None:
        sock = self._create_connection((self._pinned_ip, self.port), self.timeout, self.source_address)
        if self._tunnel_host:
            self.sock = sock
            self._tunnel()
            sock = self.sock
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)


def _is_trusted_local_origin(origin: str) -> bool:
    if origin in TRUSTED_DESKTOP_ORIGINS:
        return True  # The caller TCP peer and action header are checked before this origin is trusted.
    parsed_origin = urlparse(origin)
    if parsed_origin.scheme == "file" and not parsed_origin.hostname:
        return True  # Some desktop runtimes expose a file:// origin instead of null.
    return parsed_origin.scheme in {"http", "https"} and (parsed_origin.hostname or "") in TRUSTED_LOCAL_HOSTS  # Keep browser setup calls local-only.


def _is_desktop_origin(origin: str) -> bool:
    if origin in TRUSTED_DESKTOP_ORIGINS:
        return True  # Chromium file renderers commonly send Origin: null.
    parsed_origin = urlparse(origin)
    return parsed_origin.scheme == "file" and not parsed_origin.hostname  # Some desktop runtimes expose file://.


def _has_valid_desktop_auth_token(request: FastAPIRequest) -> bool:
    expected_token = os.environ.get(DESKTOP_AUTH_TOKEN_ENV_NAME, "").strip()
    if not expected_token:
        return False  # Desktop origins must have an Electron-provided nonce.
    return request.headers.get(DESKTOP_AUTH_TOKEN_HEADER_NAME, "").strip() == expected_token  # Compare the header token only.


def _is_trusted_local_client(host: str | None) -> bool:
    if host is None:
        return False
    if host == "localhost":
        return True
    try:
        client_ip = ip_address(host)
    except ValueError:
        return False
    if client_ip.version == 6 and client_ip.ipv4_mapped is not None:
        return client_ip.ipv4_mapped.is_loopback  # Treat ::ffff:127.0.0.1 as same-machine loopback.
    return client_ip.is_loopback  # Require the real TCP peer to be on the same machine.


def _require_trusted_local_action(request: FastAPIRequest, expected_action: str) -> None:
    if not _is_trusted_local_client(request.client.host if request.client else None):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Local action requires a local client")

    action_header = request.headers.get(LOCAL_ACTION_HEADER_NAME)
    if action_header != expected_action:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Local action requires a trusted action header")

    origin = request.headers.get("origin")
    if origin is not None and not _is_trusted_local_origin(origin):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Local action requires a trusted local origin")
    if origin is not None and _is_desktop_origin(origin) and not _has_valid_desktop_auth_token(request):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Local action requires desktop authorization")


def _require_trusted_setup_request(request: FastAPIRequest) -> None:
    _require_trusted_local_action(request, JIMENG_LOCAL_ACTION_HEADER_VALUE)  # Setup routes use the Jimeng-specific marker.


def _require_trusted_volcengine_submit_request(request: FastAPIRequest) -> None:
    _require_trusted_local_action(request, VOLCENGINE_LOCAL_ACTION_HEADER_VALUE)  # Volcengine submits can spend user API credits.


def _resolve_public_remote_ip(hostname: str) -> str | None:
    try:
        address_infos = socket.getaddrinfo(hostname, None, type=socket.SOCK_STREAM)
    except socket.gaierror:
        return None
    public_ips: list[str] = []
    for address_info in address_infos:
        resolved_host = address_info[4][0]
        try:
            resolved_ip = ip_address(resolved_host)
        except ValueError:
            return None
        if resolved_ip.version == 6 and resolved_ip.ipv4_mapped is not None:
            resolved_ip = resolved_ip.ipv4_mapped  # Apply IPv4 checks to mapped local/private addresses.
        if resolved_ip.is_loopback or resolved_ip.is_private or resolved_ip.is_link_local or resolved_ip.is_multicast or resolved_ip.is_reserved:
            return None
        public_ips.append(str(resolved_ip))
    return public_ips[0] if public_ips else None  # Pin the fetch to a public address from this validation pass.


async def _read_upload(
    upload: UploadFile | None,
    *,
    should_probe_duration: bool = False,
    media_label: str = "upload",
) -> MediaInput | None:
    if upload is None:
        return None
    suffix = Path(upload.filename or "upload.bin").suffix  # Preserve original extensions when possible.
    size_bytes = 0
    tmp_path: Path | None = None
    try:
        await upload.seek(0)  # Always stage from the beginning of the uploaded stream.
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp_file:
            tmp_path = Path(tmp_file.name)  # Store uploads on disk so requests do not hold them in memory.
            while chunk := await upload.read(1024 * 1024):
                tmp_file.write(chunk)
                size_bytes += len(chunk)
        if size_bytes == 0:
            if tmp_path:
                tmp_path.unlink(missing_ok=True)
            return None
        ffprobe_status = get_ffprobe_status() if should_probe_duration else None
        duration_seconds = probe_media_duration_seconds(tmp_path) if should_probe_duration else None  # Only audio and video references need duration metadata.
        duration_probe_skipped = bool(should_probe_duration and ffprobe_status is not None and not ffprobe_status.available)
        if should_probe_duration and not duration_probe_skipped and duration_seconds is None:
            raise ValueError(f"Could not read {media_label} duration from {upload.filename or 'upload.bin'}")
        return MediaInput(
            file_name=upload.filename or "upload.bin",
            content_type=(upload.content_type or "").strip(),
            temp_path=tmp_path,
            size_bytes=size_bytes,
            duration_seconds=duration_seconds,
            duration_probe_skipped=duration_probe_skipped,
        )
    except Exception:
        if tmp_path:
            tmp_path.unlink(missing_ok=True)  # Avoid leaving partial temp files behind on failed uploads.
        raise
    finally:
        await upload.close()  # Release FastAPI's upload handle as soon as the file is staged.


async def _read_uploads(
    uploads: list[UploadFile] | None,
    *,
    should_probe_duration: bool = False,
    media_label: str = "upload",
) -> list[MediaInput]:
    media_items: list[MediaInput] = []
    try:
        for upload in uploads or []:
            media = await _read_upload(upload, should_probe_duration=should_probe_duration, media_label=media_label)
            if media is not None:
                media_items.append(media)
        return media_items
    except Exception:
        _cleanup_media_items(media_items)
        raise  # The caller cannot clean items that were staged before this batch failed.


def _cleanup_media_items(media_items: list[MediaInput]) -> None:
    for media in media_items:
        media.cleanup()  # Best-effort cleanup is enough because temp file removal is idempotent.


def _build_job_response(request: FastAPIRequest, job: JobState) -> dict[str, object]:
    output_proxy_url = (
        str(request.url_for("download_seedance_job_output", job_id=job.id))
        if job.output_url
        else None
    )  # Hand the frontend a same-backend URL so browser fetches avoid provider CORS blocks.
    last_frame_proxy_url = (
        str(request.url_for("download_seedance_job_last_frame", job_id=job.id))
        if job.last_frame_url
        else None
    )  # Keep last-frame downloads on the same transport path as videos.
    return serialize_job(
        job,
        output_url=output_proxy_url,
        last_frame_url=last_frame_proxy_url,
    )  # Preserve the raw provider URLs separately for debugging.


def _build_job_response_from_url(base_url: str, job: JobState) -> dict[str, object]:
    http_base_url = base_url.replace("ws://", "http://", 1).replace("wss://", "https://", 1)  # WebSocket requests should still hand back HTTP proxy asset URLs.
    output_proxy_url = (
        f"{http_base_url.rstrip('/')}/api/volcengine/jobs/{job.id}/output"
        if job.output_url
        else None
    )  # WebSocket clients still need the same proxied asset paths as REST clients.
    last_frame_proxy_url = (
        f"{http_base_url.rstrip('/')}/api/volcengine/jobs/{job.id}/last-frame"
        if job.last_frame_url
        else None
    )  # Reuse the REST path layout so frontend URL normalization stays unchanged.
    return serialize_job(
        job,
        output_url=output_proxy_url,
        last_frame_url=last_frame_proxy_url,
    )  # Keep WebSocket payloads aligned with the REST serializer.


def _stream_remote_asset(remote_url: str) -> StreamingResponse:
    try:
        request = Request(
            remote_url,
            headers={
                "Accept": "*/*",
                "User-Agent": "Canva Banana UV Python Service/0.1",
            },
        )
        upstream_response = urlopen(request, timeout=60)
    except HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Volcengine asset download failed with HTTP {exc.code}") from exc
    except URLError as exc:
        raise HTTPException(status_code=502, detail=f"Volcengine asset download failed: {exc.reason}") from exc

    media_type = upstream_response.headers.get_content_type() or "application/octet-stream"  # Reuse the provider mime when available.
    response_headers: dict[str, str] = {}
    for header_name in ("Content-Disposition", "Content-Length", "ETag", "Last-Modified"):
        header_value = upstream_response.headers.get(header_name)
        if header_value:
            response_headers[header_name] = header_value  # Mirror useful file metadata for direct opens and downloads.

    def iter_content() -> Iterator[bytes]:
        try:
            while True:
                chunk = upstream_response.read(1024 * 1024)
                if not chunk:
                    break
                yield chunk
        finally:
            upstream_response.close()  # Release the upstream connection even if the client disconnects.

    return StreamingResponse(iter_content(), media_type=media_type, headers=response_headers)


def _open_pinned_remote_asset(remote_url: str, pinned_ip: str, *, provider: str) -> http.client.HTTPResponse:
    parsed_url = urlparse(remote_url)
    assert parsed_url.hostname is not None
    connection_class = _PinnedHTTPSConnection if parsed_url.scheme == "https" else _PinnedHTTPConnection
    connection = connection_class(parsed_url.hostname, pinned_ip, port=parsed_url.port, timeout=60)
    path = parsed_url.path or "/"
    if parsed_url.query:
        path = f"{path}?{parsed_url.query}"
    try:
        connection.request(
            "GET",
            path,
            headers={
                "Accept": "*/*",
                "Host": parsed_url.netloc,
                "User-Agent": "Canva Banana UV Python Service/0.1",
            },
        )  # Fetch through the checked IP while preserving the original virtual host.
        response = connection.getresponse()
    except OSError as exc:
        connection.close()
        raise HTTPException(status_code=502, detail=f"{provider} asset download failed") from exc
    if 300 <= response.status < 400:
        response.close()
        connection.close()
        raise HTTPException(status_code=403, detail=f"{provider} remote output URL redirects are not allowed")
    if response.status >= 400:
        status_code = response.status
        response.close()
        connection.close()
        raise HTTPException(status_code=502, detail=f"{provider} asset download failed with HTTP {status_code}")
    return response  # StreamingResponse closes the HTTPResponse after iterating.


def _stream_pinned_remote_asset(remote_url: str, pinned_ip: str, *, provider: str) -> StreamingResponse:
    upstream_response = _open_pinned_remote_asset(remote_url, pinned_ip, provider=provider)
    media_type = upstream_response.headers.get_content_type() or "application/octet-stream"  # Reuse the provider mime when available.
    response_headers: dict[str, str] = {}
    for header_name in ("Content-Disposition", "Content-Length", "ETag", "Last-Modified"):
        header_value = upstream_response.headers.get(header_name)
        if header_value:
            response_headers[header_name] = header_value  # Mirror useful file metadata for direct opens and downloads.
    if provider == "TokenHub":
        if upstream_response.headers.get("Content-Type") and media_type not in {"video/mp4", "application/octet-stream"}:
            upstream_response.close()
            raise HTTPException(status_code=502, detail="TokenHub output is not an MP4 video")
        media_type = "video/mp4"
        response_headers["X-Content-Type-Options"] = "nosniff"
        response_headers["Content-Disposition"] = "inline; filename=seedance.mp4"

    def iter_content() -> Iterator[bytes]:
        try:
            while True:
                chunk = upstream_response.read(1024 * 1024)
                if not chunk:
                    break
                yield chunk
        finally:
            upstream_response.close()  # Release the pinned upstream connection even if the client disconnects.

    return StreamingResponse(iter_content(), media_type=media_type, headers=response_headers)


@app.get("/health")
def healthcheck() -> dict[str, object]:
    ffprobe_status = get_ffprobe_status()
    return {
        "status": "ok",
        "ffprobeAvailable": ffprobe_status.available,
        "ffprobeSource": ffprobe_status.source,
        "ffprobePath": ffprobe_status.path,
        "ffprobeWarning": ffprobe_status.warning,
    }  # Surface backend media-probe readiness without failing the whole health check.


@app.exception_handler(CanvasCliError)
async def handle_canvas_cli_error(request: FastAPIRequest, exc: CanvasCliError):
    return JSONResponse(status_code={11: 401, 12: 403, 13: 409, 20: 504}.get(exc.exit_code, 502), content={"detail": str(exc)})


@app.exception_handler(CanvasJobError)
async def handle_canvas_job_error(request: FastAPIRequest, exc: CanvasJobError):
    return JSONResponse(status_code=exc.status_code, content={"detail": str(exc)})


@app.get("/api/jimeng/canvas/setup/status")
def jimeng_canvas_setup_status(request: FastAPIRequest) -> dict[str, object]:
    _require_trusted_setup_request(request)
    return {**get_canvas_setup_status(), "legacyCliInstallations": list_legacy_cli_installations()}


@app.post("/api/jimeng/canvas/setup/install")
def jimeng_canvas_install(request: FastAPIRequest) -> dict[str, object]:
    _require_trusted_setup_request(request)
    return install_canvas_cli()


@app.post("/api/jimeng/canvas/setup/legacy-cli/{location}/remove")
def jimeng_remove_legacy_cli(request: FastAPIRequest, location: LegacyCliLocation) -> dict[str, str]:
    _require_trusted_setup_request(request)
    if os.environ.get(DESKTOP_AUTH_TOKEN_ENV_NAME, "").strip() and not _has_valid_desktop_auth_token(request):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Local action requires desktop authorization")
    return remove_legacy_cli(location)


@app.post("/api/jimeng/canvas/setup/login")
def jimeng_canvas_login(request: FastAPIRequest) -> dict[str, object]:
    _require_trusted_setup_request(request)
    return start_canvas_login()


@app.post("/api/jimeng/canvas/setup/login/check")
def jimeng_canvas_login_check(request: FastAPIRequest, login_session_id: str, poll: int = 30) -> dict[str, object]:
    _require_trusted_setup_request(request)
    return check_canvas_login(login_session_id, poll_seconds=min(30, max(0, poll)))


@app.get("/api/jimeng/canvas/catalog")
def jimeng_canvas_catalog(request: FastAPIRequest, kind: Literal["video", "image"]) -> dict[str, object]:
    _require_trusted_setup_request(request)
    return get_canvas_catalog(kind)


@app.post("/api/jimeng/canvas/jobs")
async def jimeng_canvas_prepare(request: FastAPIRequest) -> dict[str, object]:
    _require_trusted_setup_request(request)
    staged: list[MediaInput] = []
    async with request.form(max_files=50, max_fields=1) as form:
        raw_spec = form.get("spec")
        files = form.getlist("files")
        if not isinstance(raw_spec, str) or any(not isinstance(file, StarletteUploadFile) for file in files):
            raise HTTPException(status_code=422, detail="A Canvas generation specification and uploaded file references are required")
        try:
            spec = CanvasJobRequest.model_validate_json(raw_spec)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="Invalid Canvas generation specification") from exc
        try:
            for file in files:
                if isinstance(file, StarletteUploadFile):
                    media = await _read_upload(file)
                    if media is None:
                        raise HTTPException(status_code=422, detail="A Canvas reference upload is empty")
                    staged.append(media)
            task = asyncio.create_task(run_in_threadpool(prepare_canvas_job, spec, staged))
            try:
                return await asyncio.shield(task)
            except asyncio.CancelledError:
                completion = asyncio.gather(task, return_exceptions=True)
                while not completion.done():
                    try:
                        await asyncio.shield(completion)
                    except asyncio.CancelledError:
                        continue
                raise
        finally:
            _cleanup_media_items(staged)


@app.get("/api/jimeng/canvas/jobs/{job_id}")
def jimeng_canvas_observe(request: FastAPIRequest, job_id: UUID) -> dict[str, object]:
    _require_trusted_setup_request(request)
    return get_canvas_job(job_id)


class CanvasJobApproval(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: str = Field(min_length=1, max_length=128)


@app.post("/api/jimeng/canvas/jobs/{job_id}/resume-preparation")
def jimeng_canvas_resume_preparation(request: FastAPIRequest, job_id: UUID) -> dict[str, object]:
    _require_trusted_setup_request(request)
    return resume_canvas_preparation(job_id)


@app.post("/api/jimeng/canvas/jobs/{job_id}/approve")
def jimeng_canvas_approve(request: FastAPIRequest, job_id: UUID, approval: CanvasJobApproval) -> dict[str, object]:
    _require_trusted_setup_request(request)
    return approve_canvas_job(job_id, approval.revision)


@app.post("/api/jimeng/canvas/jobs/{job_id}/cancel")
def jimeng_canvas_cancel(request: FastAPIRequest, job_id: UUID) -> dict[str, object]:
    _require_trusted_setup_request(request)
    return cancel_canvas_job(job_id)


@app.post("/api/jimeng/canvas/jobs/{job_id}/dismiss")
def jimeng_canvas_dismiss(request: FastAPIRequest, job_id: UUID) -> None:
    _require_trusted_setup_request(request)
    dismiss_canvas_job(job_id)


@app.get("/api/jimeng/canvas/jobs/{job_id}/assets/{asset_id}")
def jimeng_canvas_asset(request: FastAPIRequest, job_id: UUID, asset_id: UUID) -> FileResponse:
    _require_trusted_setup_request(request)
    path, content_type = get_canvas_asset(job_id, asset_id)
    return FileResponse(path, media_type=content_type)


class DraftFinalizationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    draftTaskId: str
    resolution: Literal["1080p", "4k"]
    outputFormat: Literal["mp4", "mov"] | None = None
    returnLastFrame: bool | None = None
    watermark: bool | None = None
    priority: int | None = Field(default=None, ge=0, le=9)


class DraftResumeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    requestId: str
    draftTaskId: str | None = None
    resolution: Literal["1080p", "4k"] | None = None


@app.post("/api/volcengine/draft-finalizations")
def finalize_seedance_draft(request: FastAPIRequest, body: DraftFinalizationRequest) -> dict[str, object]:
    _require_trusted_volcengine_submit_request(request)
    try:
        job = create_draft_finalization(DraftFinalizationPayload(
            draft_task_id=body.draftTaskId,
            resolution=body.resolution,
            output_format=body.outputFormat,
            return_last_frame=body.returnLastFrame,
            watermark=body.watermark,
            priority=body.priority,
        ))
        return _build_job_response(request, job)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except DraftFinalizationNotSubmitted as exc:
        raise HTTPException(status_code=503, detail={"code": "draft-not-submitted", "message": str(exc)}) from exc
    except ArkAPIStatusError as exc:
        status_code = exc.status_code if exc.status_code in {400, 401, 403, 404, 422, 429} else 500
        raise HTTPException(status_code=status_code, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/volcengine/resume")
def resume_seedance_draft_finalization(request: FastAPIRequest, body: DraftResumeRequest) -> dict[str, object]:
    _require_trusted_volcengine_submit_request(request)
    try:
        return _build_job_response(request, resume_draft_finalization(
            body.requestId, draft_task_id=body.draftTaskId, resolution=body.resolution,
        ))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except DraftFinalizationUnavailable as exc:
        raise HTTPException(status_code=410, detail={
            "code": "draft-task-unavailable", "message": str(exc), "confirmedRequestId": exc.confirmed_request_id,
        }) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


class LastFrameRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    requestId: str


@app.post("/api/volcengine/last-frames")
def resume_seedance_last_frame(request: FastAPIRequest, body: LastFrameRequest) -> dict[str, object]:
    _require_trusted_volcengine_submit_request(request)
    try:
        return _build_job_response(request, resume_last_frame_task(body.requestId))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except DraftFinalizationUnavailable as exc:
        raise HTTPException(status_code=410, detail={
            "code": "draft-task-unavailable", "message": str(exc), "confirmedRequestId": exc.confirmed_request_id,
        }) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


_seedream_submit_slot = asyncio.Semaphore(1)


@app.post("/api/volcengine/images/generations")
async def submit_seedream_images(request: FastAPIRequest) -> dict[str, object]:
    _require_trusted_volcengine_submit_request(request)
    async with _seedream_submit_slot:
        form = FormData()
        try:
            try:
                form = await read_image_form(request)
            except TimeoutError as exc:
                raise HTTPException(status_code=408, detail="Image upload timed out") from exc
            values: dict[str, str] = {}
            for name in ("operation", "prompt", "size", "output_format", "background"):
                value = form.get(name)
                if value is not None:
                    if not isinstance(value, str):
                        raise ValueError(f"{name} must be text")
                    values[name] = value
            if "operation" not in values:
                raise HTTPException(status_code=422, detail="operation is required")
            uploads: list[StarletteUploadFile] = []
            for upload in form.getlist("images"):
                if not isinstance(upload, StarletteUploadFile):
                    raise ValueError("images must be uploaded files")
                uploads.append(upload)
            options = validate_image_options(
                values["operation"], values.get("prompt", ""), values.get("size"),
                values.get("output_format", "png"), values.get("background", "auto"), len(uploads),
            )
            staged_images = await read_image_uploads(uploads, layerize=options.operation == "layerize")
            generation = asyncio.create_task(run_in_threadpool(generate_images, options, staged_images))
            try:
                return await asyncio.shield(generation)
            except asyncio.CancelledError:
                completion = asyncio.gather(generation, return_exceptions=True)
                while not completion.done():
                    try:
                        await asyncio.shield(completion)
                    except asyncio.CancelledError:
                        continue
                raise
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except ImageGenerationUpstreamError as exc:
            status_code = exc.status_code if exc.status_code in {400, 401, 403, 404, 422, 429} else 502
            raise HTTPException(status_code=status_code, detail=str(exc)) from exc
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        finally:
            await form.close()


@app.post("/api/volcengine/jobs")
async def submit_seedance_job(
    request: FastAPIRequest,
    prompt: str = Form(...),
    model_id: str = Form(DEFAULT_MODEL_ID),
    variant: str = Form("smart"),
    ratio: str = Form("16:9"),
    duration: int = Form(5),
    resolution: str | None = Form(None),
    output_format: str | None = Form(None),
    generate_audio: bool = Form(False),
    camera_fixed: bool = Form(False),
    web_search: bool = Form(False),
    return_last_frame: bool = Form(False),
    watermark: bool = Form(False),
    priority: int | None = Form(None),
    draft: bool = Form(False),
    reference_sources: str | None = Form(None),
    primary_image: UploadFile | None = File(None),
    last_frame_image: UploadFile | None = File(None),
    reference_images: list[UploadFile] | None = File(None),
    reference_videos: list[UploadFile] | None = File(None),
    reference_audios: list[UploadFile] | None = File(None),
) -> dict[str, object]:
    _require_trusted_volcengine_submit_request(request)
    payload: SeedanceJobPayload | None = None
    staged_media: list[MediaInput] = []
    try:
        if is_tokenhub(model_id):
            validate_configuration(get_settings(), has_media=bool(primary_image or last_frame_image or reference_images or reference_videos or reference_audios))
            if variant not in {"smart", "reference", "edit", "extend"}:
                raise ValueError("Unsupported TokenHub generation mode")
            if ratio not in {"21:9", "16:9", "4:3", "1:1", "3:4", "9:16", "adaptive"}:
                raise ValueError("Unsupported TokenHub ratio")
            if resolution is not None and resolution not in {"480p", "720p", "1080p"}:
                raise ValueError("Unsupported TokenHub resolution")
        if output_format is not None and output_format not in {"mp4", "mov"}:
            raise ValueError(f"Unsupported output_format: {output_format}")  # Seedance 2.5 only accepts mp4 or mov.
        primary_image_media = await _read_upload(primary_image)
        if primary_image_media is not None:
            staged_media.append(primary_image_media)

        last_frame_image_media = await _read_upload(last_frame_image)
        if last_frame_image_media is not None:
            staged_media.append(last_frame_image_media)

        reference_image_media = await _read_uploads(reference_images)
        staged_media.extend(reference_image_media)

        reference_video_media = await _read_uploads(reference_videos, should_probe_duration=True, media_label="reference video")
        staged_media.extend(reference_video_media)

        reference_audio_media = await _read_uploads(reference_audios, should_probe_duration=True, media_label="reference audio")
        staged_media.extend(reference_audio_media)

        references = resolve_reference_sources(reference_sources, {
            "image": reference_image_media,
            "video": reference_video_media,
            "audio": reference_audio_media,
        })
        payload = SeedanceJobPayload(
            prompt=prompt,
            model_id=model_id,
            variant=variant if variant in {"smart", "reference", "edit", "extend"} else "smart",
            ratio=ratio if ratio in {"21:9", "16:9", "4:3", "1:1", "3:4", "9:16", "adaptive"} else "16:9",
            duration=duration,
            resolution=resolution if resolution in {"480p", "720p", "1080p", "4k"} else None,
            output_format=output_format,  # type: ignore[arg-type]  # Validated against the mp4/mov whitelist above.
            generate_audio=generate_audio,
            camera_fixed=camera_fixed,
            web_search=web_search,
            return_last_frame=return_last_frame,
            watermark=watermark,
            priority=priority,
            draft=draft,
            primary_image=primary_image_media,
            last_frame_image=last_frame_image_media,
            reference_images=references["image"],
            reference_videos=references["video"],
            reference_audios=references["audio"],
        )
        job = create_job(payload)
        payload = None  # The worker now owns the staged media lifecycle.
        return _build_job_response(request, job)
    except ValueError as exc:
        if payload is not None:
            payload.cleanup()  # Discard staged files for rejected jobs.
        else:
            _cleanup_media_items(staged_media)
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        if payload is not None:
            payload.cleanup()  # Clean up staged files on unexpected submission failures.
        else:
            _cleanup_media_items(staged_media)
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/api/volcengine/jobs/{job_id}")
def get_seedance_job(job_id: str, request: FastAPIRequest) -> dict[str, object]:
    job = job_store.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return _build_job_response(request, job)


@app.post("/api/volcengine/jobs/{job_id}/resume")
def resume_seedance_job(job_id: str, request: FastAPIRequest) -> dict[str, object]:
    _require_trusted_volcengine_submit_request(request)
    try:
        job = resume_tokenhub_job(job_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    if not job:
        raise HTTPException(status_code=404, detail="TokenHub job is no longer available to resume")
    return _build_job_response(request, job)


@app.websocket("/api/volcengine/jobs/{job_id}/ws")
async def stream_seedance_job(job_id: str, websocket: WebSocket) -> None:
    await websocket.accept()  # Accept first so the client receives an explicit close code on missing jobs.
    job_queue: asyncio.Queue[JobState] = asyncio.Queue()  # Queue job snapshots as the worker mutates them.
    event_loop = asyncio.get_running_loop()
    websocket_base_url = str(websocket.base_url).rstrip("/")  # Build proxy asset URLs from the active request host.
    closed = False

    def handle_job_update(job: JobState) -> None:
        if closed:
            return
        try:
            event_loop.call_soon_threadsafe(job_queue.put_nowait, job)
        except RuntimeError:
            return  # Ignore late worker notifications after the request loop is gone.

    subscription = job_store.subscribe(job_id, handle_job_update)
    if subscription is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Job not found")
        return

    current_job, unsubscribe = subscription

    try:
        await websocket.send_json(_build_job_response_from_url(websocket_base_url, current_job))
        if current_job.status in job_store.TERMINAL_STATUSES:
            await websocket.close(code=status.WS_1000_NORMAL_CLOSURE)  # Close immediately after the terminal snapshot is delivered.
            return

        while True:
            next_job = await job_queue.get()
            await websocket.send_json(_build_job_response_from_url(websocket_base_url, next_job))
            if next_job.status in job_store.TERMINAL_STATUSES:
                await websocket.close(code=status.WS_1000_NORMAL_CLOSURE)  # Deliver the final state before the socket shuts down.
                return
    except WebSocketDisconnect:
        return
    finally:
        closed = True
        unsubscribe()  # Remove the per-job listener when the client disconnects.


@app.get("/api/volcengine/jobs/{job_id}/output", name="download_seedance_job_output")
def download_seedance_job_output(job_id: str) -> StreamingResponse:
    job = job_store.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if not job.output_url:
        raise HTTPException(status_code=404, detail="Job output is not available")
    if is_tokenhub(job.model_id):
        try:
            validate_output_url(job.output_url)
        except RuntimeError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from None
        hostname = urlparse(job.output_url).hostname
        pinned_ip = _resolve_public_remote_ip(hostname) if hostname else None
        if not pinned_ip:
            raise HTTPException(status_code=403, detail="TokenHub output must resolve to a public host")
        return _stream_pinned_remote_asset(job.output_url, pinned_ip, provider="TokenHub")
    return _stream_remote_asset(job.output_url)  # Proxy the generated video through the local backend for browser compatibility.


@app.get("/api/volcengine/jobs/{job_id}/last-frame", name="download_seedance_job_last_frame")
def download_seedance_job_last_frame(job_id: str) -> StreamingResponse:
    job = job_store.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if not job.last_frame_url:
        raise HTTPException(status_code=404, detail="Job last frame is not available")
    return _stream_remote_asset(job.last_frame_url)  # Keep optional last-frame assets reachable through the same proxy path.
