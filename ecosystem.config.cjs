module.exports = {
  apps: [
    {
      name: "focus-center",
      script: "./standalone/server.js",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "250M",
      env: {
        NODE_ENV: "production",
        PORT: 3000,
        HOSTNAME: "0.0.0.0",
        DATABASE_PATH: "./data/focus-center.db",
      },
    },
  ],
};
