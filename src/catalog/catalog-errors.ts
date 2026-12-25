import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
export async function catalogWrite<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === 'P2002')
      throw new ConflictException(
        'Name or abbreviation already exists in this scope',
      );
    if (code === 'P2003')
      throw new ConflictException(
        'Record is referenced by other data or relation no longer exists',
      );
    if (code === 'P2025')
      throw new NotFoundException('Record no longer exists');
    throw error;
  }
}
export function requireChanges(dto: object) {
  if (!Object.values(dto).some((value) => value !== undefined))
    throw new BadRequestException('At least one update field is required');
}
