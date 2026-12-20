import { IsFQDN, IsString, MaxLength } from 'class-validator';

export class RequestDomainChallengeDto {
  @IsString()
  @IsFQDN({ require_tld: true })
  @MaxLength(253)
  domain!: string;
}

export class VerifyDomainDto {
  @IsString()
  @IsFQDN({ require_tld: true })
  @MaxLength(253)
  domain!: string;
}
