import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AdminsController } from './admins.controller';
import { CustomersController } from './customers.controller';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [PrismaModule],
  controllers: [AdminsController, CustomersController, UsersController],
  providers: [UsersService],
})
export class UsersModule {}
