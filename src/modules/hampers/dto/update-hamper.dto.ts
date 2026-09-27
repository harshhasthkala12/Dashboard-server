import { PartialType } from '@nestjs/swagger';
import { CreateHamperDto } from './create-hamper.dto';

export class UpdateHamperDto extends PartialType(CreateHamperDto) {}
