#!/usr/bin/env node

import { initializeDatabases, closeDatabases } from './config/database.js';
import AgentManager from './agents/agentManager.js';
import CLIInterface from './cli/interface.js';
import chalk from 'chalk';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

class Application {
  constructor() {
    this.agentManager = null;
    this.cli = null;
  }

  async initialize() {
    console.log(chalk.cyan('🚀 Starting LangChain PostgreSQL AI Assistant with Claude Sonnet 4...\n'));

    // Check for required environment variables
    if (!process.env.ANTHROPIC_API_KEY) {
      console.log(chalk.red('❌ Error: ANTHROPIC_API_KEY not found in environment variables'));
      console.log(chalk.yellow('Please set your Anthropic API key in the .env file'));
      process.exit(1);
    }

    // Initialize database connections
    console.log(chalk.blue('📊 Connecting to PostgreSQL databases...'));
    const dbSuccess = await initializeDatabases();
    
    if (!dbSuccess) {
      console.log(chalk.red('❌ Failed to connect to databases'));
      console.log(chalk.yellow('Please check your database configuration in .env file'));
      process.exit(1);
    }

    // Initialize agent manager
    this.agentManager = new AgentManager();
    const agentSuccess = await this.agentManager.initializeAgents();
    
    if (!agentSuccess) {
      console.log(chalk.red('❌ Failed to initialize AI agents'));
      process.exit(1);
    }

    // Initialize CLI interface
    this.cli = new CLIInterface(this.agentManager);
    
    console.log(chalk.green('✅ Application initialized successfully with Claude Sonnet 4!\n'));
    return true;
  }

  async start() {
    try {
      const success = await this.initialize();
      if (success) {
        // Setup graceful shutdown
        this.setupGracefulShutdown();
        
        // Start CLI interface
        await this.cli.start();
      }
    } catch (error) {
      console.error(chalk.red('❌ Application failed to start:'), error.message);
      process.exit(1);
    }
  }

  setupGracefulShutdown() {
    const shutdown = async (signal) => {
      console.log(chalk.yellow(`\n📡 Received ${signal}. Shutting down gracefully...`));
      
      if (this.cli) {
        this.cli.stop();
      }
      
      await closeDatabases();
      console.log(chalk.green('👋 Application closed successfully'));
      process.exit(0);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    
    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      console.error(chalk.red('💥 Uncaught Exception:'), error);
      shutdown('uncaughtException');
    });

    process.on('unhandledRejection', (reason, promise) => {
      console.error(chalk.red('💥 Unhandled Rejection at:'), promise, 'reason:', reason);
      shutdown('unhandledRejection');
    });
  }
}

// Start the application
const app = new Application();
app.start();
