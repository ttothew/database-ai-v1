import inquirer from 'inquirer';
import chalk from 'chalk';
import ora from 'ora';
import boxen from 'boxen';
import { EmailImportManager } from '../services/emailImportManager.js';
import { ReplyDetectionService } from '../services/replyDetectionService.js';

class CLIInterface {
  constructor(agentManager) {
    this.agentManager = agentManager;
    this.isRunning = false;
    this.emailImportManager = new EmailImportManager();
    this.replyDetectionService = new ReplyDetectionService();
  }

  displayWelcome() {
    const welcome = boxen(
      chalk.cyan.bold('🤖 LangChain PostgreSQL AI Assistant\n') +
      chalk.magenta.bold('Powered by Claude 3.5 Sonnet 4\n\n') +
      chalk.white('Connected to three PostgreSQL databases:\n') +
      chalk.green('• Session Database\n') +
      chalk.green('• Knowledge Database\n') +
      chalk.green('• Anonymize Database\n\n') +
      chalk.yellow('Type your questions in natural language!'),
      {
        padding: 1,
        margin: 1,
        borderStyle: 'round',
        borderColor: 'cyan'
      }
    );
    console.log(welcome);
  }

  displayHelp() {
    const help = boxen(
      chalk.cyan.bold('📚 Available Commands\n\n') +
      chalk.yellow.bold('Database Commands:\n') +
      chalk.white('• /switch <database>    - Switch to session, knowledge, or anonymize\n') +
      chalk.white('• /current              - Show current database\n') +
      chalk.white('• /tables [database]    - Show table information\n') +
      chalk.white('• /query-all <question> - Query all databases\n') +
      chalk.white('• /cross-db <question>  - Cross-database analysis\n') +
      chalk.white('• /raw <sql>           - Execute raw SQL query\n\n') +
      chalk.yellow.bold('Gmail Integration:\n') +
      chalk.white('• /gmail-import [count] - Import emails from Gmail (default: 100)\n') +
      chalk.white('• /gmail-search <query> - Import emails matching search query\n') +
      chalk.white('• /gmail-profile        - Show Gmail account information\n') +
      chalk.white('• /email-search <term>  - Search imported emails in database\n') +
      chalk.white('• /recent-emails [count]- Show recent imported emails\n\n') +
      chalk.yellow.bold('Anonymized Email Commands:\n') +
      chalk.white('• /anonymized-search <term>  - Search anonymized emails (AI-safe)\n') +
      chalk.white('• /recent-anonymized [count] - Show recent anonymized emails\n') +
      chalk.white('• /anonymization-stats       - Show anonymization statistics\n\n') +
      chalk.yellow.bold('Reply Detection Commands:\n') +
      chalk.white('• /detect-replies            - Download sent emails and detect replies\n') +
      chalk.white('• /reply-stats               - Show reply detection statistics\n\n') +
      chalk.yellow.bold('System Commands:\n') +
      chalk.white('• /help                - Show this help message\n') +
      chalk.white('• /status              - Show system status\n') +
      chalk.white('• /clear               - Clear screen\n') +
      chalk.white('• /exit                - Exit application\n\n') +
      chalk.green('💡 You can also ask questions in natural language!'),
      {
        padding: 1,
        margin: 1,
        borderStyle: 'round',
        borderColor: 'cyan'
      }
    );
    console.log(help);
  }

  displayStatus() {
    const currentDb = this.agentManager.getCurrentDatabase();
    const availableDbs = this.agentManager.getAvailableDatabases();
    
    const status = boxen(
      chalk.cyan.bold('📊 System Status\n\n') +
      chalk.white(`Current Database: ${chalk.green.bold(currentDb)}\n`) +
      chalk.white(`Available Databases: ${chalk.green(availableDbs.join(', '))}\n`) +
      chalk.white(`AI Model: ${chalk.magenta('Claude 3.5 Sonnet 4')}\n`) +
      chalk.white(`Status: ${chalk.green.bold('Connected')}`),
      {
        padding: 1,
        margin: 1,
        borderStyle: 'round',
        borderColor: 'blue'
      }
    );
    console.log(status);
  }

  async handleCommand(input) {
    const trimmed = input.trim();
    
    if (!trimmed.startsWith('/')) {
      // Natural language query
      return await this.handleNaturalLanguageQuery(trimmed);
    }

    const [command, ...args] = trimmed.slice(1).split(' ');
    const argument = args.join(' ');

    switch (command.toLowerCase()) {
      case 'help':
        this.displayHelp();
        break;

      case 'status':
        this.displayStatus();
        break;

      case 'clear':
        console.clear();
        this.displayWelcome();
        break;

      case 'exit':
        console.log(chalk.yellow('👋 Goodbye!'));
        this.stop();
        break;

      case 'current':
        const currentDb = this.agentManager.getCurrentDatabase();
        console.log(chalk.blue(`Current database: ${chalk.green.bold(currentDb)}`));
        break;

      case 'switch':
        if (!argument) {
          console.log(chalk.red('❌ Please specify a database'));
          console.log(chalk.yellow('Available: session, knowledge, anonymize'));
          break;
        }
        
        try {
          this.agentManager.switchDatabase(argument);
          console.log(chalk.green(`✅ Switched to ${chalk.bold(argument)} database`));
        } catch (error) {
          console.log(chalk.red('❌ Failed to switch database:'), error.message);
        }
        break;

      case 'tables':
        await this.handleTablesCommand(argument);
        break;

      case 'query-all':
        if (!argument) {
          console.log(chalk.red('❌ Please provide a question'));
          break;
        }
        await this.handleQueryAllCommand(argument);
        break;

      case 'cross-db':
        if (!argument) {
          console.log(chalk.red('❌ Please provide a question'));
          break;
        }
        await this.handleCrossDbCommand(argument);
        break;

      case 'raw':
        if (!argument) {
          console.log(chalk.red('❌ Please provide a SQL query'));
          break;
        }
        await this.handleRawQueryCommand(argument);
        break;

      case 'gmail-import':
        const count = parseInt(argument) || 100;
        await this.handleGmailImportCommand(count);
        break;

      case 'gmail-search':
        if (!argument) {
          console.log(chalk.red('❌ Please provide a search query'));
          break;
        }
        await this.handleGmailSearchCommand(argument);
        break;

      case 'gmail-profile':
        await this.handleGmailProfileCommand();
        break;

      case 'email-search':
        await this.handleEmailSearchCommand(argument);
        break;

      case 'recent-emails':
        const emailCount = parseInt(argument) || 20;
        await this.handleRecentEmailsCommand(emailCount);
        break;

      case 'anonymized-search':
        await this.handleAnonymizedSearchCommand(argument);
        break;

      case 'recent-anonymized':
        const anonymizedCount = parseInt(argument) || 20;
        await this.handleRecentAnonymizedCommand(anonymizedCount);
        break;

      case 'anonymization-stats':
        await this.handleAnonymizationStatsCommand();
        break;

      case 'detect-replies':
        await this.handleDetectRepliesCommand();
        break;

      case 'reply-stats':
        await this.handleReplyStatsCommand();
        break;

      default:
        console.log(chalk.red(`❌ Unknown command: ${command}`));
        console.log(chalk.yellow('Type /help to see available commands'));
        break;
    }
  }

  async handleNaturalLanguageQuery(question) {
    const spinner = ora(`Querying ${this.agentManager.getCurrentDatabase()} database...`).start();
    
    try {
      const result = await this.agentManager.queryCurrentDatabase(question);
      spinner.stop();
      
      if (result.success) {
        console.log(chalk.green.bold(`\n✅ Result from ${result.database} database:`));
        console.log(chalk.white(result.result));
      } else {
        console.log(chalk.red.bold(`\n❌ Error from ${result.database} database:`));
        console.log(chalk.red(result.error));
      }
    } catch (error) {
      spinner.stop();
      console.log(chalk.red.bold('\n❌ Query failed:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleTablesCommand(dbName) {
    const targetDb = dbName || this.agentManager.getCurrentDatabase();
    const spinner = ora(`Getting table information for ${targetDb}...`).start();
    
    try {
      const tableInfo = await this.agentManager.getTableInfo(targetDb);
      spinner.stop();
      
      if (tableInfo) {
        console.log(chalk.green.bold(`\n📋 Tables in ${targetDb} database:`));
        console.log(chalk.white(tableInfo));
      } else {
        console.log(chalk.red(`❌ Could not retrieve table information for ${targetDb}`));
      }
    } catch (error) {
      spinner.stop();
      console.log(chalk.red.bold('\n❌ Failed to get table information:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleQueryAllCommand(question) {
    const spinner = ora('Querying all databases...').start();
    
    try {
      const results = await this.agentManager.queryAllDatabases(question);
      spinner.stop();
      
      console.log(chalk.cyan.bold('\n🔍 Results from all databases:\n'));
      
      for (const [dbName, result] of Object.entries(results)) {
        console.log(chalk.blue.bold(`--- ${dbName.toUpperCase()} DATABASE ---`));
        
        if (result.success) {
          console.log(chalk.green('✅ Success:'));
          console.log(chalk.white(result.result));
        } else {
          console.log(chalk.red('❌ Error:'));
          console.log(chalk.red(result.error));
        }
        console.log(''); // Empty line for spacing
      }
    } catch (error) {
      spinner.stop();
      console.log(chalk.red.bold('\n❌ Query failed:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleCrossDbCommand(question) {
    const spinner = ora('Performing cross-database analysis...').start();
    
    try {
      const result = await this.agentManager.crossDatabaseQuery(question);
      spinner.stop();
      
      if (result.success) {
        console.log(chalk.cyan.bold('\n🔗 Cross-Database Analysis:'));
        console.log(chalk.white(result.analysis));
      } else {
        console.log(chalk.red.bold('\n❌ Analysis failed:'));
        console.log(chalk.red(result.error));
      }
    } catch (error) {
      spinner.stop();
      console.log(chalk.red.bold('\n❌ Cross-database query failed:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleRawQueryCommand(query) {
    const currentDb = this.agentManager.getCurrentDatabase();
    const spinner = ora(`Executing raw SQL on ${currentDb}...`).start();
    
    try {
      const result = await this.agentManager.executeRawQuery(currentDb, query);
      spinner.stop();
      
      if (result.success) {
        console.log(chalk.green.bold(`\n✅ Raw query result from ${result.database}:`));
        console.log(chalk.white(JSON.stringify(result.result, null, 2)));
      } else {
        console.log(chalk.red.bold(`\n❌ Raw query failed on ${result.database}:`));
        console.log(chalk.red(result.error));
      }
    } catch (error) {
      spinner.stop();
      console.log(chalk.red.bold('\n❌ Raw query execution failed:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleGmailImportCommand(count) {
    console.log(chalk.blue(`🚀 Starting Gmail import with anonymization pipeline...`));
    console.log(chalk.yellow(`📧 Importing ${count} emails from Gmail`));
    console.log(chalk.blue(`🔒 Original emails → privatedata database (no AI access)`));
    console.log(chalk.yellow(`🔐 Anonymized emails → knowledge database (AI accessible)`));
    
    try {
      // Initialize the email import manager first
      const initialized = await this.emailImportManager.initialize();
      if (!initialized) {
        console.log(chalk.red.bold('\n❌ Failed to initialize Gmail Import Manager'));
        return;
      }

      const result = await this.emailImportManager.importEmails(count);
      
      if (result.success) {
        console.log(chalk.green.bold('\n✅ Gmail import with anonymization completed successfully!'));
        console.log(chalk.green(`   📥 Imported: ${result.imported} original emails`));
        console.log(chalk.yellow(`   ⏭️  Skipped: ${result.skipped} emails (duplicates)`));
        console.log(chalk.blue(`   🔒 Anonymized: ${result.anonymized} emails for AI analysis`));
        console.log(chalk.cyan(`   📊 Total processed: ${result.total} emails`));
        
        if (result.anonymized > 0) {
          console.log(chalk.magenta('\n🎯 Anonymization Summary:'));
          console.log(chalk.white(`   • Original emails stored in privatedata (no AI access)`));
          console.log(chalk.white(`   • Anonymization mappings stored privately`));
          console.log(chalk.white(`   • Anonymized content stored in knowledge database`));
          console.log(chalk.green(`   • AI agents can now analyze anonymized content safely`));
        }
      } else {
        console.log(chalk.red.bold('\n❌ Gmail import failed:'));
        console.log(chalk.red(result.error));
      }
    } catch (error) {
      console.log(chalk.red.bold('\n❌ Gmail import failed:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleGmailSearchCommand(query) {
    if (!query) {
      console.log(chalk.red('❌ Please provide a search query'));
      console.log(chalk.yellow('Example: /gmail-search "from:boss@company.com"'));
      return;
    }

    const spinner = ora('Initializing Gmail Import Manager...').start();
    
    try {
      // Stop spinner before initialization to allow OAuth input if needed
      spinner.stop();
      console.log(chalk.blue('🚀 Initializing Gmail Import Manager...'));
      
      // Initialize the email import manager first
      const initialized = await this.emailImportManager.initialize();
      if (!initialized) {
        console.log(chalk.red.bold('\n❌ Failed to initialize Gmail Import Manager'));
        return;
      }

      // Restart spinner for email import
      const importSpinner = ora(`Importing emails matching query: ${query}...`).start();
      const result = await this.emailImportManager.importEmails(100, query);
      importSpinner.stop();
      
      if (result.success) {
        console.log(chalk.green.bold(`\n✅ Gmail search import completed!`));
        console.log(chalk.green(`   📥 Imported: ${result.imported} emails`));
        console.log(chalk.yellow(`   ⏭️  Skipped: ${result.skipped} emails (duplicates)`));
        console.log(chalk.blue(`   🔍 Query: "${query}"`));
        console.log(chalk.blue(`   🔒 Stored in: privatedata database (no AI access)`));
      } else {
        console.log(chalk.red.bold(`\n❌ Gmail search import failed: ${result.error}`));
      }
    } catch (error) {
      console.log(chalk.red.bold('\n❌ Gmail search import failed:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleGmailProfileCommand() {
    const spinner = ora('Retrieving Gmail profile...').start();
    
    try {
      // Initialize the email import manager first
      const initialized = await this.emailImportManager.initialize();
      if (!initialized) {
        spinner.stop();
        console.log(chalk.red.bold('\n❌ Failed to initialize Gmail Import Manager'));
        return;
      }

      const profile = await this.emailImportManager.getGmailProfile();
      spinner.stop();
      
      console.log(chalk.green.bold(`\n✅ Gmail Profile Information:`));
      console.log(chalk.cyan(`   📧 Email: ${profile.emailAddress}`));
      console.log(chalk.cyan(`   📊 Messages Total: ${profile.messagesTotal}`));
      console.log(chalk.cyan(`   🏷️  Labels Total: ${profile.labelsTotal}`));
      console.log(chalk.cyan(`   📈 History ID: ${profile.historyId}`));
    } catch (error) {
      spinner.stop();
      console.log(chalk.red.bold('\n❌ Gmail profile retrieval failed:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleEmailSearchCommand(term) {
    if (!term) {
      console.log(chalk.red('❌ Please provide a search term'));
      console.log(chalk.yellow('Example: /email-search "meeting"'));
      return;
    }

    const spinner = ora('Searching imported emails...').start();
    
    try {
      // Initialize the email import manager first
      const initialized = await this.emailImportManager.initialize();
      if (!initialized) {
        spinner.stop();
        console.log(chalk.red.bold('\n❌ Failed to initialize Gmail Import Manager'));
        return;
      }

      const emails = await this.emailImportManager.searchEmails(term);
      spinner.stop();
      
      console.log(chalk.green.bold(`\n✅ Found ${emails.length} emails matching "${term}"`));
      console.log(chalk.blue(`   🔒 Searched in: privatedata database (no AI access)`));
      
      if (emails.length > 0) {
        console.log(chalk.cyan('\n📧 Search Results:'));
        emails.slice(0, 10).forEach((email, index) => {
          console.log(chalk.white(`\n${index + 1}. ${email.subject || 'No Subject'}`));
          console.log(chalk.gray(`   From: ${email.sender_name || email.sender_email || 'Unknown'}`));
          console.log(chalk.gray(`   Date: ${new Date(email.email_date).toLocaleDateString()}`));
          console.log(chalk.gray(`   Snippet: ${email.snippet || 'No preview available'}`));
        });
        
        if (emails.length > 10) {
          console.log(chalk.yellow(`\n... and ${emails.length - 10} more emails`));
        }
      } else {
        console.log(chalk.yellow('\n📭 No emails found. Try importing some emails first with /gmail-import'));
      }
    } catch (error) {
      spinner.stop();
      console.log(chalk.red.bold('\n❌ Email search failed:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleRecentEmailsCommand(count) {
    const limit = parseInt(count) || 20;
    const spinner = ora(`Retrieving ${limit} recent emails...`).start();
    
    try {
      // Initialize the email import manager first
      const initialized = await this.emailImportManager.initialize();
      if (!initialized) {
        spinner.stop();
        console.log(chalk.red.bold('\n❌ Failed to initialize Gmail Import Manager'));
        return;
      }

      const emails = await this.emailImportManager.getRecentEmails(limit);
      spinner.stop();
      
      console.log(chalk.green.bold(`\n✅ Retrieved ${emails.length} recent emails`));
      console.log(chalk.blue(`   🔒 From: privatedata database (no AI access)`));
      
      if (emails.length > 0) {
        console.log(chalk.cyan('\n📧 Recent Emails:'));
        emails.forEach((email, index) => {
          console.log(chalk.white(`\n${index + 1}. ${email.subject || 'No Subject'}`));
          console.log(chalk.gray(`   From: ${email.sender_name || email.sender_email || 'Unknown'}`));
          console.log(chalk.gray(`   Date: ${new Date(email.email_date).toLocaleDateString()}`));
          console.log(chalk.gray(`   Snippet: ${email.snippet || 'No preview available'}`));
        });
      } else {
        console.log(chalk.yellow('\n📭 No emails found. Try importing some emails first with /gmail-import'));
      }
    } catch (error) {
      spinner.stop();
      console.log(chalk.red.bold('\n❌ Recent emails retrieval failed:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleAnonymizedSearchCommand(term) {
    if (!term) {
      console.log(chalk.red('❌ Please provide a search term'));
      console.log(chalk.yellow('Example: /anonymized-search "meeting"'));
      return;
    }

    const spinner = ora('Searching anonymized emails...').start();
    
    try {
      // Initialize the email import manager first
      const initialized = await this.emailImportManager.initialize();
      if (!initialized) {
        spinner.stop();
        console.log(chalk.red.bold('\n❌ Failed to initialize Email Import Manager'));
        return;
      }

      const emails = await this.emailImportManager.searchAnonymizedEmails(term);
      spinner.stop();
      
      console.log(chalk.green.bold(`\n✅ Found ${emails.length} anonymized emails matching "${term}"`));
      console.log(chalk.blue(`   🔒 Searched in: knowledge database (AI-safe)`));
      
      if (emails.length > 0) {
        console.log(chalk.cyan('\n🔐 Anonymized Search Results:'));
        emails.slice(0, 10).forEach((email, index) => {
          console.log(chalk.white(`\n${index + 1}. ${email.anonymized_subject || 'No Subject'}`));
          console.log(chalk.gray(`   From: ${email.anonymized_sender || 'Unknown'}`));
          console.log(chalk.gray(`   Date: ${new Date(email.received_date).toLocaleDateString()}`));
          console.log(chalk.gray(`   Snippet: ${email.anonymized_snippet || 'No preview available'}`));
          console.log(chalk.blue(`   Original ID: ${email.original_email_id}`));
        });
        
        if (emails.length > 10) {
          console.log(chalk.yellow(`\n... and ${emails.length - 10} more anonymized emails`));
        }
        
        console.log(chalk.magenta('\n🛡️  Privacy Note: All personal information has been anonymized'));
      } else {
        console.log(chalk.yellow('\n📭 No anonymized emails found. Try importing emails first with /gmail-import'));
      }
    } catch (error) {
      spinner.stop();
      console.log(chalk.red.bold('\n❌ Anonymized email search failed:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleRecentAnonymizedCommand(count) {
    const limit = parseInt(count) || 20;
    const spinner = ora(`Retrieving ${limit} recent anonymized emails...`).start();
    
    try {
      // Initialize the email import manager first
      const initialized = await this.emailImportManager.initialize();
      if (!initialized) {
        spinner.stop();
        console.log(chalk.red.bold('\n❌ Failed to initialize Email Import Manager'));
        return;
      }

      const emails = await this.emailImportManager.getRecentAnonymizedEmails(limit);
      spinner.stop();
      
      console.log(chalk.green.bold(`\n✅ Retrieved ${emails.length} recent anonymized emails`));
      console.log(chalk.blue(`   🔒 From: knowledge database (AI-safe)`));
      
      if (emails.length > 0) {
        console.log(chalk.cyan('\n🔐 Recent Anonymized Emails:'));
        emails.forEach((email, index) => {
          console.log(chalk.white(`\n${index + 1}. ${email.anonymized_subject || 'No Subject'}`));
          console.log(chalk.gray(`   From: ${email.anonymized_sender || 'Unknown'}`));
          console.log(chalk.gray(`   Date: ${new Date(email.received_date).toLocaleDateString()}`));
          console.log(chalk.gray(`   Snippet: ${email.anonymized_snippet || 'No preview available'}`));
          console.log(chalk.blue(`   Original ID: ${email.original_email_id}`));
        });
        
        console.log(chalk.magenta('\n🛡️  Privacy Note: All personal information has been anonymized'));
      } else {
        console.log(chalk.yellow('\n📭 No anonymized emails found. Try importing emails first with /gmail-import'));
      }
    } catch (error) {
      spinner.stop();
      console.log(chalk.red.bold('\n❌ Recent anonymized emails retrieval failed:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleAnonymizationStatsCommand() {
    const spinner = ora('Gathering anonymization statistics...').start();
    
    try {
      // Initialize the email import manager first
      const initialized = await this.emailImportManager.initialize();
      if (!initialized) {
        spinner.stop();
        console.log(chalk.red.bold('\n❌ Failed to initialize Email Import Manager'));
        return;
      }

      const stats = await this.emailImportManager.getAnonymizationStats();
      spinner.stop();
      
      if (stats) {
        console.log(chalk.green.bold('\n📊 Anonymization Statistics'));
        console.log(chalk.cyan('═'.repeat(50)));
        
        console.log(chalk.white(`📧 Original Emails (privatedata): ${chalk.green.bold(stats.originalEmails)}`));
        console.log(chalk.white(`🔒 Anonymized Emails (knowledge): ${chalk.blue.bold(stats.anonymizedEmails)}`));
        console.log(chalk.white(`🗝️  Total Mappings: ${chalk.yellow.bold(stats.totalMappings)}`));
        
        if (Object.keys(stats.mappingsByType).length > 0) {
          console.log(chalk.magenta('\n🏷️  Mappings by Entity Type:'));
          Object.entries(stats.mappingsByType).forEach(([type, count]) => {
            console.log(chalk.white(`   • ${type}: ${chalk.cyan.bold(count)}`));
          });
        }
        
        console.log(chalk.green('\n🛡️  Privacy Protection:'));
        console.log(chalk.white('   • Original emails: No AI access (privatedata)'));
        console.log(chalk.white('   • Anonymization mappings: No AI access (privatedata)'));
        console.log(chalk.white('   • Anonymized content: AI accessible (knowledge)'));
        
        const anonymizationRate = stats.originalEmails > 0 
          ? ((stats.anonymizedEmails / stats.originalEmails) * 100).toFixed(1)
          : '0.0';
        console.log(chalk.yellow(`\n📈 Anonymization Rate: ${anonymizationRate}%`));
        
      } else {
        console.log(chalk.yellow('\n📊 No anonymization statistics available'));
        console.log(chalk.gray('Try importing some emails first with /gmail-import'));
      }
    } catch (error) {
      spinner.stop();
      console.log(chalk.red.bold('\n❌ Failed to get anonymization statistics:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleDetectRepliesCommand() {
    console.log(chalk.blue('🚀 Starting reply detection...'));
    try {
      const result = await this.replyDetectionService.detectReplies();
      console.log(chalk.green.bold(`\n✅ Reply detection completed!`));
      console.log(chalk.green(`   📨 Detected replies: ${result.detectedReplies}`));
      console.log(chalk.yellow(`   ⏭️  Skipped emails: ${result.skippedEmails}`));
    } catch (error) {
      console.log(chalk.red.bold('\n❌ Reply detection failed:'));
      console.log(chalk.red(error.message));
    }
  }

  async handleReplyStatsCommand() {
    console.log(chalk.blue('📊 Gathering reply statistics...'));
    try {
      const stats = await this.replyDetectionService.getReplyStats();
      
      if (!stats) {
        console.log(chalk.yellow('\n📭 No email data found. Try importing emails first with /gmail-import'));
        return;
      }
      
      console.log(chalk.green.bold('\n📊 Email & Reply Statistics'));
      console.log(chalk.cyan('═'.repeat(50)));
      console.log(chalk.white(`� Total Emails: ${chalk.blue.bold(stats.total_emails)}`));
      console.log(chalk.white(`📥 Received Emails: ${chalk.green.bold(stats.received_emails)}`));
      console.log(chalk.white(`� Sent Emails: ${chalk.yellow.bold(stats.sent_emails)}`));
      console.log(chalk.white(`📨 Replied Emails: ${chalk.green.bold(stats.replied_emails)}`));
      console.log(chalk.white(`📭 Unreplied Emails: ${chalk.red.bold(stats.unreplied_emails)}`));
      console.log(chalk.white(`📊 Reply Rate: ${chalk.yellow.bold(stats.reply_percentage || 0)}%`));
    } catch (error) {
      console.log(chalk.red.bold('\n❌ Failed to get reply statistics:'));
      console.log(chalk.red(error.message));
    }
  }

  async start() {
    this.isRunning = true;
    this.displayWelcome();
    
    while (this.isRunning) {
      try {
        const currentDb = this.agentManager.getCurrentDatabase();
        const { input } = await inquirer.prompt([
          {
            type: 'input',
            name: 'input',
            message: chalk.blue(`[${currentDb}]>`),
            prefix: ''
          }
        ]);

        if (input.trim()) {
          await this.handleCommand(input);
        }
      } catch (error) {
        if (error.name === 'ExitPromptError') {
          // User pressed Ctrl+C
          this.stop();
        } else {
          console.log(chalk.red('❌ An error occurred:'), error.message);
        }
      }
    }
  }

  stop() {
    this.isRunning = false;
    process.exit(0);
  }
}

export default CLIInterface;
