import type { Request, Response } from 'express';
import { UnauthorizedError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import {
  type StudentsService,
  studentsService as defaultStudentsService,
} from './students.service.js';
import type { CreateStudentProfileInput, UpdateStudentProfileInput } from './students.types.js';

function getAuthenticatedUserId(req: Request): string {
  const userId = req.user?.userId;
  if (!userId) {
    throw new UnauthorizedError('Authentication required');
  }
  return userId;
}

export class StudentsController {
  constructor(private readonly service: StudentsService = defaultStudentsService) {}

  createProfile = async (req: Request, res: Response): Promise<void> => {
    const userId = getAuthenticatedUserId(req);
    const input = req.body as CreateStudentProfileInput;
    const profile = await this.service.createProfile(userId, input);
    sendSuccess(res, 201, 'Student profile created successfully', profile);
  };

  getProfile = async (req: Request, res: Response): Promise<void> => {
    const userId = getAuthenticatedUserId(req);
    const profile = await this.service.getProfile(userId);
    sendSuccess(res, 200, 'Student profile fetched successfully', profile);
  };

  updateProfile = async (req: Request, res: Response): Promise<void> => {
    const userId = getAuthenticatedUserId(req);
    const input = req.body as UpdateStudentProfileInput;
    const profile = await this.service.updateProfile(userId, input);
    sendSuccess(res, 200, 'Student profile updated successfully', profile);
  };

  getOnboardingStatus = async (req: Request, res: Response): Promise<void> => {
    const userId = getAuthenticatedUserId(req);
    const status = await this.service.getOnboardingStatus(userId);
    sendSuccess(res, 200, 'Onboarding status fetched successfully', status);
  };
}
