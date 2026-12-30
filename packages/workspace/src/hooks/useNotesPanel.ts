import { useCallback, useRef, useState } from 'react';
import type { CanvasNote, Point } from '../types';
import type { NotesPanelFocusRequest } from '../components/NotesPanel';
import type { PanToAnchorRequest } from '../components/Canvas';
import type { NotePlace } from '../services/nodeGraph/notePins';
import type { CommitOverrides } from './useCanvasHistory';

type UseNotesPanelArgs = {
  displayedNotes: CanvasNote[];
  setLiveNotes: (notes: CanvasNote[]) => void;
  handleCommit: (overrides?: CommitOverrides) => void;
};

// Notes side panel: open/close, focus-a-note requests, canvas pan-to-pin requests,
// and note CRUD on top of the shared canvas history.
export function useNotesPanel({ displayedNotes, setLiveNotes, handleCommit }: UseNotesPanelArgs) {
  const [isNotesPanelOpen, setIsNotesPanelOpen] = useState(false);
  const [notesPanelFocusRequest, setNotesPanelFocusRequest] = useState<NotesPanelFocusRequest | null>(null);
  const [panToAnchorRequest, setPanToAnchorRequest] = useState<PanToAnchorRequest | null>(null);
  const noteLabelCounterRef = useRef(1); // Monotonic — labels are never reused after deletion.

  const handleNoteTextChange = useCallback((noteId: string, text: string) => {
    const targetNotes = displayedNotes;
    const noteIndex = targetNotes.findIndex(n => n.id === noteId);
    if (noteIndex === -1) return;

    const newNotes = [...targetNotes];
    newNotes[noteIndex] = { ...newNotes[noteIndex], text };
    setLiveNotes(newNotes);
  }, [displayedNotes, setLiveNotes]);

  const focusNoteInPanel = useCallback((noteId: string) => {
    setIsNotesPanelOpen(true);
    setNotesPanelFocusRequest(prev => ({ noteId, token: (prev?.token ?? 0) + 1 }));
  }, []);

  const createNote = useCallback((place?: NotePlace) => {
    const newNote: CanvasNote = {
      id: crypto.randomUUID(),
      text: '',
      ...(place ? { label: noteLabelCounterRef.current++, ...place } : {}),
    };
    handleCommit({ notes: [...displayedNotes, newNote] });
    focusNoteInPanel(newNote.id);
  }, [displayedNotes, focusNoteInPanel, handleCommit]);

  const createPin = useCallback(({ x, y }: Point) => createNote({ anchor: { x, y } }), [createNote]);

  const handleAddPanelNote = useCallback(() => {
    createNote();
  }, [createNote]);

  const handleDeleteNote = useCallback((noteId: string) => {
    // Undoable; removes the canvas pin along with the note.
    handleCommit({ notes: displayedNotes.filter(note => note.id !== noteId) });
  }, [displayedNotes, handleCommit]);

  // Clicking a note's pin badge in the panel pans the canvas to its anchor.
  const handleJumpToAnchor = useCallback((anchor: Point) => {
    setPanToAnchorRequest(prev => ({ x: anchor.x, y: anchor.y, token: (prev?.token ?? 0) + 1 }));
  }, []);

  const toggleNotesPanel = useCallback(() => {
    setIsNotesPanelOpen(prev => !prev);
  }, []);

  return {
    isNotesPanelOpen,
    setIsNotesPanelOpen,
    notesPanelFocusRequest,
    panToAnchorRequest,
    noteLabelCounterRef,
    handleNoteTextChange,
    focusNoteInPanel,
    createNote,
    createPin,
    handleAddPanelNote,
    handleDeleteNote,
    handleJumpToAnchor,
    toggleNotesPanel,
  };
}
