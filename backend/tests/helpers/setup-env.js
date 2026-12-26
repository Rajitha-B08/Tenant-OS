process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-'.padEnd(48, 'x');
process.env.JWT_EXPIRES_IN = '1h';
process.env.PLATFORM_ADMIN_KEY = 'test-platform-key-'.padEnd(40, 'k'); // 32+ characters
process.env.BCRYPT_SALT_ROUNDS = '4'; // fast hashing in tests