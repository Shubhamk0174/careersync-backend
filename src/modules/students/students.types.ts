export interface StudentProfileDto {
  id: string;
  userId: string;
  fullName: string;
  dateOfBirth: string;
  age: number;
  classLevel: number;
  schoolName: string;
  board: string | null;
  schoolCity: string | null;
  schoolState: string | null;
  preferredLanguage: string | null;
  profileImageUrl: string | null;
  academicInterests: string[];
  careerInterests: string[];
  onboardingCompleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface OnboardingStatusDto {
  onboardingCompleted: boolean;
  profileExists: boolean;
  missingRequiredFields: string[];
}

export interface CreateStudentProfileInput {
  fullName: string;
  dateOfBirth: Date;
  classLevel: number;
  schoolName: string;
  board?: string | null;
  schoolCity?: string | null;
  schoolState?: string | null;
  preferredLanguage?: string | null;
  profileImageUrl?: string | null;
  academicInterests?: string[];
  careerInterests?: string[];
}

export interface UpdateStudentProfileInput {
  fullName?: string;
  dateOfBirth?: Date;
  classLevel?: number;
  schoolName?: string;
  board?: string | null;
  schoolCity?: string | null;
  schoolState?: string | null;
  preferredLanguage?: string | null;
  profileImageUrl?: string | null;
  academicInterests?: string[];
  careerInterests?: string[];
}
