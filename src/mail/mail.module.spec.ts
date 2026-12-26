import { normalizeSmtpPassword } from './mail.module';

describe('normalizeSmtpPassword', () => {
  it('removes visual spacing from Gmail app passwords', () => {
    expect(
      normalizeSmtpPassword(' smtp.gmail.com ', ' abcd efgh ijkl mnop '),
    ).toBe('abcdefghijklmnop');
  });

  it('only trims surrounding whitespace for other SMTP providers', () => {
    expect(normalizeSmtpPassword('smtp.example.com', ' password ')).toBe(
      'password',
    );
  });
});
