// Use a random port for tests to avoid conflicts with running dev server
process.env.PORT = "0";
process.env.NODE_ENV = "test";
process.env.DB_HOST = "localhost";
process.env.DB_PORT = "5432";
process.env.DB_NAME = "energy_trading";
process.env.DB_USER = "postgres";
process.env.DB_PASSWORD = "your_local_db_password";
process.env.JWT_SECRET = "test_jwt_secret_for_testing_only_32chars";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.LOG_LEVEL = "error";
