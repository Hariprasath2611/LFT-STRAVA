import { Global, Module } from '@nestjs/common';
import { DatabaseService } from './database.service';
import {
  ActivitiesRepository,
  ChallengesRepository,
  GoalsRepository,
  SocialRepository,
  UsersRepository,
} from './repositories';

const REPOSITORIES = [
  UsersRepository,
  ActivitiesRepository,
  GoalsRepository,
  SocialRepository,
  ChallengesRepository,
];

@Global()
@Module({
  providers: [DatabaseService, ...REPOSITORIES],
  exports: [DatabaseService, ...REPOSITORIES],
})
export class DatabaseModule {}
