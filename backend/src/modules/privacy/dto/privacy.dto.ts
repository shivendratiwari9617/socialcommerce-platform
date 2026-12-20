import { IsOptional, IsString, Equals, MaxLength } from 'class-validator';

export class DeleteAccountDto {
  // Accounts created with Google sign-in have no password
  @IsOptional() @IsString() @MaxLength(200) password?: string;
  @Equals('DELETE') confirm: string;
}
