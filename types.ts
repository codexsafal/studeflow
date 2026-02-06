
export enum DocType {
  PDF = 'PDF',
  NOTE = 'NOTE'
}

export interface Subject {
  id: string;
  name: string;
  color: string;
  icon: string;
}

export interface DocumentRecord {
  id: string;
  subjectId: string;
  title: string;
  content: string; // Base64 for PDF or raw text for Notes
  type: DocType;
  createdAt: number;
  summary?: string;
  tags?: string[];
  isImportant?: boolean;
}

export interface Task {
  id: string;
  text: string;
  dueDate?: string;
  completed: boolean;
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export interface AppState {
  subjects: Subject[];
  documents: DocumentRecord[];
  tasks: Task[];
}
