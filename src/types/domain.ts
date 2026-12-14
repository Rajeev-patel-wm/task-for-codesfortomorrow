export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChatSummary {
  id: string;
  type: "direct" | "group";
  name: string | null;
  memberIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  text: string;
  createdAt: Date;
  updatedAt?: Date;
  deletedAt?: Date;
  isDeleted: boolean;
}

export interface MessagePage {
  messages: ChatMessage[];
  nextCursor: string | null;
}
