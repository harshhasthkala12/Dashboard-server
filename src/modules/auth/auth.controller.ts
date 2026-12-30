import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiForbiddenResponse,
  ApiHeader,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import {
  CancelChallengeDto,
  CreateChallengeDto,
} from './dto/create-challenge.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

interface AuthenticatedRequest extends Request {
  user: {
    _id: unknown;
    email: string;
    isVerified: boolean;
  };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('challenge')
  @HttpCode(HttpStatus.OK)
  createChallenge(
    @Body() dto: CreateChallengeDto,
    @Headers('x-auth-issuer-secret') issuerSecret: string | undefined,
  ) {
    return this.authService.createChallenge(
      dto.email,
      dto.otp,
      issuerSecret,
      dto.challengeId,
    );
  }

  @Post('challenge/cancel')
  @HttpCode(HttpStatus.OK)
  cancelChallenge(
    @Body() dto: CancelChallengeDto,
    @Headers('x-auth-issuer-secret') issuerSecret: string | undefined,
  ) {
    return this.authService.cancelChallenge(dto.challengeId, issuerSecret);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: 'X-Auth-Issuer-Secret',
    description: 'Server-to-server secret held by the Next.js auth function',
    required: true,
  })
  @ApiBody({ type: LoginDto })
  @ApiOkResponse({
    schema: { example: { token: 'eyJhbGciOiJIUzI1NiIs...' } },
  })
  @ApiForbiddenResponse({ description: 'Invalid auth issuer credentials' })
  login(
    @Body() dto: LoginDto,
    @Headers('x-auth-issuer-secret') issuerSecret: string | undefined,
  ) {
    return this.authService.login(
      dto.email,
      dto.challengeId,
      dto.otp,
      issuerSecret,
    );
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({
    schema: {
      example: {
        _id: 'admin@example.com',
        email: 'admin@example.com',
        isVerified: true,
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  getMe(@Req() request: AuthenticatedRequest) {
    return request.user;
  }
}
