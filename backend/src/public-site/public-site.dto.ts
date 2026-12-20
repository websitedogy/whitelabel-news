import { IsIn, IsString, Matches, MaxLength } from 'class-validator';

export class TrackAdEventDto {
  @IsString()
  @MaxLength(100)
  @Matches(/^[a-zA-Z0-9_-]+$/)
  adId!: string;

  @IsIn(['IMPRESSION', 'CLICK'])
  eventType!: 'IMPRESSION' | 'CLICK';
}
