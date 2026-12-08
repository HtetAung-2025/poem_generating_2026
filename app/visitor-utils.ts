// Visitor ID utilities (used for displaying retrieved Visitor IDs)
// ID creation has been moved to the separate visitor-id-system project

export const visitorKey = "kakushin:visitor";
const pendingKey = "kakushin:pending";

export function recoverCreation() {
  try {
    const stored = localStorage.getItem(pendingKey);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

export const clearCreation = () => localStorage.removeItem(pendingKey);
