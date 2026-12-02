export interface NoteRow { id: string; title: string; tags: string[]; pinned: boolean; locked: boolean; updatedAt: string; snippet: string | null }
export interface Note { id: string; title: string; body: string; tags: string[]; pinned: boolean; locked: boolean; updatedAt: string }
export const parseTags = (s: string) => s.split(",").map((t) => t.trim()).filter(Boolean);
