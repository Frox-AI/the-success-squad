import type { Book, LiveSession, Paper } from './api';

export type Tab = 'home' | 'learn' | 'books' | 'practice' | 'more';
export type Route =
  | { name: 'auth' }
  | { name: 'subject'; subject: string }
  | { name: 'book'; book: Book }
  /** Native reader. `url` is the ORIGINAL source URL (paper.url /
   *  book read URL) — the reader backend resolves it via
   *  GET /api/reader/info?url=…; it is never opened directly. */
  | {
      name: 'reader'; title: string; url: string;
      kind?: 'paper' | 'book'; source?: string; fallback?: string;
    }
  | { name: 'papers' }
  | { name: 'paperMode' }
  | { name: 'revision' }
  | { name: 'examPlan' }
  | { name: 'mock' }
  | { name: 'games' }
  | { name: 'tutor' }
  | { name: 'settings' }
  | { name: 'search' }
  | { name: 'library' }
  | { name: 'flashcards' }
  | { name: 'daily' }
  | { name: 'progress' }
  | { name: 'notes'; subject?: string; chapter?: string }
  | { name: 'downloads' }
  | { name: 'videos' }
  | { name: 'live' }
  | { name: 'liveRoom'; session: LiveSession }
  | { name: 'community' }
  | { name: 'admin' }
  | { name: 'notifications' }
  | { name: 'leaderboard' }
  | { name: 'assignments' }
  | { name: 'timetable' }
  | { name: 'tools' }
  | { name: 'planner' }
  | { name: 'focus' }
  | { name: 'formulas' }
  | { name: 'dictionary' }
  | { name: 'calculators' }
  | { name: 'converter' }
  | { name: 'periodic' }
  | { name: 'geoQuiz' }
  | { name: 'typing' }
  | { name: 'certificates' }
  | { name: 'badges' }
  | { name: 'parent' }
  | { name: 'doubts' }
  | { name: 'polls' }
  | { name: 'events' }
  | { name: 'offline' }
  | { name: 'accessibility' }
  | { name: 'help' };

export interface Nav {
  push: (r: Route) => void;
  pop: () => void;
  goTab: (t: Tab) => void;
}
export type { Book, Paper };
