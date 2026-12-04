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
      out_file: "./logs/out.log",
      error_file: "./logs/error.log",
      merge_logs: true,
      kill_timeout: 5000,
      exp_backoff_restart_delay: 100,
      env: {
        NODE_ENV: "production",
        PORT: 3000,
        HOSTNAME: "0.0.0.0",
        DATABASE_PATH: "./data/focus-center.db",
        LOG_LEVEL: "info",
        LOG_FORMAT: "json",
      },
    },
  ],
};
