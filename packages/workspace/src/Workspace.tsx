import { forwardRef, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import App from './App';
import { mountWorkspaceRuntime } from './services/runtimeConfig';
import { clearDebugLogs } from './services/debugLog';
import type { WorkspaceHandle, WorkspaceProps } from './workspaceTypes';
import { LocaleProvider, useLocale } from './localization/LocaleProvider';

const WorkspaceContent = forwardRef<WorkspaceHandle, WorkspaceProps>(function WorkspaceContent({
  className = '', children, onStateChange, ...options
}, ref) {
  const rootRef = useRef<HTMLDivElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const initialOptions = useRef(options);
  const [ready, setReady] = useState(false);
  const { locale } = useLocale();

  useLayoutEffect(() => {
    const portal = document.createElement('div');
    portalRef.current = portal;
    portal.className = 'canva-banana-portal';
    portal.style.setProperty('--canva-banana-ui-scale', initialOptions.current.standalone ? '1' : '0.8');
    const release = mountWorkspaceRuntime(initialOptions.current, rootRef.current!, portal);
    document.body.appendChild(portal);
    setReady(true);
    return () => {
      release();
      portal.remove();
      portalRef.current = null;
      clearDebugLogs();
    };
  }, []); // Runtime/project changes use a new React key, avoiding mixed in-flight credentials or source handles.

  useLayoutEffect(() => {
    if (portalRef.current) portalRef.current.lang = locale;
  }, [locale]);

  return (
    <div ref={rootRef} lang={locale} className={`canva-banana-workspace ${className}`} style={{ '--canva-banana-ui-scale': options.standalone ? 1 : 0.8 } as CSSProperties} tabIndex={-1}>
      {ready && <App editorRef={ref} standalone={options.standalone === true} onStateChange={onStateChange} />}
      {children}
    </div>
  );
});

export const Workspace = forwardRef<WorkspaceHandle, WorkspaceProps>(function Workspace(props, ref) {
  return (
    <LocaleProvider desktopLocale={props.desktopBridge?.locale} standalone={props.standalone === true} hasDesktopBridge={Boolean(props.desktopBridge)}>
      <WorkspaceContent {...props} ref={ref} />
    </LocaleProvider>
  );
});
