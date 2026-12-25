import * as bcrypt from 'bcrypt';
const saltRounds = 10;

export const hashPasswordHelper = async (plainPassword: string) => {
    return bcrypt.hash(plainPassword, saltRounds);
}

export const comparePasswordHelper = async (plainPassword: string, hashPassword: string) => {
    return bcrypt.compare(plainPassword, hashPassword);
}