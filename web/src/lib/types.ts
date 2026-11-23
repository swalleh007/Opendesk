export type Role = "ADMIN" | "AGENT" | "CUSTOMER";
export type Status = "NEW" | "OPEN" | "PENDING" | "ON_HOLD" | "SOLVED" | "CLOSED";
export type Priority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
export type TicketType = "QUESTION" | "INCIDENT" | "PROBLEM" | "TASK";

export const STATUSES: Status[] = ["NEW", "OPEN", "PENDING", "ON_HOLD", "SOLVED", "CLOSED"];
export const PRIORITIES: Priority[] = ["LOW", "NORMAL", "HIGH", "URGENT"];
export const TYPES: TicketType[] = ["QUESTION", "INCIDENT", "PROBLEM", "TASK"];

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  organizationId: number | null;
  phone?: string | null;
  notes?: string | null;
  active?: boolean;
  organization?: { id: number; name: string } | null;
  createdAt?: string;
  groups?: { group: { id: number; name: string } }[];
  _count?: { requestedTickets: number; assignedTickets: number };
}

export interface UserRef {
  id: number;
  name: string;
  email: string;
  role?: Role;
}

export interface Ticket {
  id: number;
  subject: string;
  status: Status;
  priority: Priority;
  type: TicketType;
  channel: string;
  tags: string;
  requesterId: number;
  assigneeId: number | null;
  groupId: number | null;
  organizationId: number | null;
  firstReplyDueAt: string | null;
  resolutionDueAt: string | null;
  firstRepliedAt: string | null;
  solvedAt: string | null;
  satisfaction: "GOOD" | "BAD" | null;
  satisfactionComment: string | null;
  createdAt: string;
  updatedAt: string;
  requester: UserRef & { organizationId: number | null };
  assignee: UserRef | null;
  group: { id: number; name: string } | null;
  organization: { id: number; name: string } | null;
  comments?: Comment[];
  events?: TicketEvent[];
}

export interface Comment {
  id: number;
  body: string;
  public: boolean;
  via: string;
  createdAt: string;
  author: UserRef | null;
}

export interface TicketEvent {
  id: number;
  field: string;
  fromValue: string | null;
  toValue: string | null;
  source: string;
  createdAt: string;
  actor: { id: number; name: string } | null;
}

export interface Organization {
  id: number;
  name: string;
  domain: string | null;
  notes: string | null;
  createdAt: string;
  _count?: { users: number; tickets: number };
  users?: User[];
}

export interface Group {
  id: number;
  name: string;
  description: string | null;
  members: { user: UserRef }[];
  _count?: { tickets: number };
}

export interface MacroActions {
  status?: Status;
  priority?: Priority;
  type?: TicketType;
  assigneeId?: number | "me" | null;
  groupId?: number | null;
  addTags?: string[];
  removeTags?: string[];
  public?: boolean;
}

export interface Macro {
  id: number;
  title: string;
  description: string | null;
  body: string | null;
  actions: MacroActions;
  active: boolean;
}

export interface ViewConditions {
  status?: Status[];
  priority?: Priority[];
  type?: TicketType[];
  assignee?: "me" | "unassigned" | number;
  groupId?: number;
  tag?: string;
  slaBreached?: boolean;
}

export interface View {
  id: number;
  title: string;
  conditions: ViewConditions;
  position: number;
  active: boolean;
  count?: number;
}

export interface TriggerCondition {
  field: string;
  operator: "is" | "is_not" | "contains" | "not_contains";
  value: string;
}

export type TriggerAction =
  | { type: "set"; field: "status" | "priority" | "type" | "assigneeId" | "groupId"; value: string | number | null }
  | { type: "add_tags" | "remove_tags" | "internal_note" | "public_reply"; value: string };

export interface Trigger {
  id: number;
  title: string;
  active: boolean;
  position: number;
  event: "created" | "updated" | "any";
  conditions: TriggerCondition[];
  actions: TriggerAction[];
}

export interface SlaPolicy {
  id: number;
  priority: Priority;
  firstReplyMinutes: number;
  resolutionMinutes: number;
}

export interface Category {
  id: number;
  name: string;
  description: string | null;
  icon: string | null;
  position: number;
  _count?: { articles: number };
}

export interface Article {
  id: number;
  title: string;
  body: string;
  categoryId: number;
  published: boolean;
  views: number;
  helpfulYes: number;
  helpfulNo: number;
  createdAt: string;
  updatedAt: string;
  category?: { id: number; name: string };
  author?: { id: number; name: string } | null;
}

export interface Settings {
  helpdeskName: string;
  brandColor: string;
  supportEmail: string;
  helpCenterTitle: string;
  helpCenterDescription: string;
  timeZone: string;
  customerLanguage: string;
  allowPublicRequests: string;
  aiAgentEnabled: string;
  aiAgentInstructions: string;
}

export interface Appointment {
  id: number;
  requesterId: number;
  agentId: number | null;
  ticketId: number | null;
  title: string;
  description: string | null;
  startAt: string;
  endAt: string;
  status: "CONFIRMED" | "COMPLETED" | "CANCELLED";
  requester: UserRef & { email: string };
  agent: (UserRef & { email: string }) | null;
  ticket: { id: number; subject: string; status: Status } | null;
}

export interface FollowUp {
  id: number;
  ticketId: number;
  title: string;
  message: string;
  scheduledAt: string;
  sentAt: string | null;
  status: "PENDING" | "SENT" | "CANCELLED";
  ticket: { id: number; subject: string; status: Status; requester: UserRef & { email: string } };
  creator: { id: number; name: string } | null;
}

export interface ChannelConnection {
  id: number;
  name: string;
  type: "WEBSITE" | "APPLICATION" | "WHATSAPP" | "SMS" | "EMAIL";
  publicKey: string | null;
  enabled: boolean;
  config: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}
