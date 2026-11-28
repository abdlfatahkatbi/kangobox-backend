import { RegisterDto } from './register.dto';

/**
 * Dedicated DTO used exclusively by ADMIN to provision WORKER accounts.
 * Inherits all strict validation and password-strength rules from RegisterDto.
 */
export class CreateWorkerDto extends RegisterDto {}
