export const ROLES = ["ADMIN", "AGENT", "CUSTOMER"] as const;
export const STATUSES = ["NEW", "OPEN", "PENDING", "ON_HOLD", "SOLVED", "CLOSED"] as const;
export const PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
export const TYPES = ["QUESTION", "INCIDENT", "PROBLEM", "TASK"] as const;
export const CHANNELS = ["WEB", "EMAIL", "AGENT", "API", "WHATSAPP", "SMS", "APPLICATION", "WEBSITE"] as const;

export type Role = (typeof ROLES)[number];
export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];

export const isStaff = (role: string) => role === "ADMIN" || role === "AGENT";
