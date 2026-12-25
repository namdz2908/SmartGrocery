export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  isSystemAdmin: boolean;
}
