import type { AccountRole } from "../types/auth";

export function isAccountRole(value: string | string[] | undefined): value is AccountRole {
  return value === "customer" || value === "worker";
}

export function validateName(value: string): string | undefined {
  if (value.trim().length < 2) {
    return "Enter your full name.";
  }
}

export function validateEmail(value: string): string | undefined {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    return "Enter a valid email address.";
  }
}

export function validatePhone(value: string): string | undefined {
  const normalized = value.replace(/[\s()-]/g, "");
  if (!/^\+?\d{10,15}$/.test(normalized)) {
    return "Enter a valid phone number, including the country code if needed.";
  }
}

export function validatePassword(value: string): string | undefined {
  if (value.length < 8) {
    return "Use at least 8 characters.";
  }
  if (!/[A-Z]/.test(value) || !/[a-z]/.test(value) || !/\d/.test(value)) {
    return "Include an uppercase letter, a lowercase letter, and a number.";
  }
}
