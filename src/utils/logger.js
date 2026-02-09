import chalk from 'chalk';

export class Logger {
  constructor(module = 'APP') {
    this.module = module;
  }

  info(message, ...args) {
    console.log(chalk.blue(`[${this.module}]`), message, ...args);
  }

  success(message, ...args) {
    console.log(chalk.green(`[${this.module}]`), message, ...args);
  }

  warn(message, ...args) {
    console.log(chalk.yellow(`[${this.module}]`), message, ...args);
  }

  error(message, ...args) {
    console.error(chalk.red(`[${this.module}]`), message, ...args);
  }

  debug(message, ...args) {
    if (process.env.DEBUG) {
      console.log(chalk.gray(`[${this.module}]`), message, ...args);
    }
  }
}

export const logger = new Logger();
