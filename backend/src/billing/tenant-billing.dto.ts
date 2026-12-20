import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class StartSubscriptionCheckoutDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  planId!: string;

  @IsEnum(['MONTHLY', 'ANNUAL'])
  billingCycle!: 'MONTHLY' | 'ANNUAL';
}

export class ChangeSubscriptionPlanDto extends StartSubscriptionCheckoutDto {}
