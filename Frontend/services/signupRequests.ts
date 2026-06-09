/**
 * signupRequests.ts — legacy localStorage shim, kept for backwards compatibility.
 * New code should use getSignupRequests / approveSignupRequest / rejectSignupRequest
 * from apiService.ts (backend-persisted).
 */

export interface SignupRequest {
  id: string;
  full_name: string;
  email: string;
  department: string;
  requested_at: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
}

/** @deprecated Use getSignupRequests from apiService instead. */
export const getRequests = (): SignupRequest[] => [];

/** @deprecated Pending count is now fetched from the backend. */
export const getPendingCount = (): number => 0;

/** @deprecated Use rejectSignupRequest from apiService instead. */
export const updateRequestStatus = (_id: string, _status: 'APPROVED' | 'REJECTED'): void => {};

/** @deprecated Use POST /api/auth/signup-request instead. */
export const addRequest = (_req: Pick<SignupRequest, 'full_name' | 'email' | 'department'>): void => {};
