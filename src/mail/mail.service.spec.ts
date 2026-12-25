import { Test, TestingModule } from '@nestjs/testing';
import { MailerService } from '@nestjs-modules/mailer';
import { MailService } from './mail.service';

describe('MailService', () => {
  let service: MailService;
  let mailerService: { sendMail: jest.Mock };

  beforeEach(async () => {
    mailerService = { sendMail: jest.fn().mockResolvedValue(undefined) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MailService,
        { provide: MailerService, useValue: mailerService },
      ],
    }).compile();

    service = module.get<MailService>(MailService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('sends the verification email using the register template', async () => {
    await service.sendVerificationEmail(
      'person@example.com',
      'Test User',
      '042731',
    );

    expect(mailerService.sendMail).toHaveBeenCalledWith({
      to: 'person@example.com',
      subject: 'Mã xác minh tài khoản SmartGrocery',
      template: 'register',
      context: { name: 'Test User', verificationToken: '042731' },
    });
  });
});
