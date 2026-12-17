export interface AuthenticatedUser {
  userId: string;
  role: 'STUDENT';
  tokenId?: string;
}

export interface ErrorDetail {
  field: string;
  message: string;
}

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  message: string;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ErrorDetail[];
  };
}
