# LangChain PostgreSQL AI Assistant

A powerful Node.js application that integrates LangChain with three PostgreSQL databases, providing natural language querying capabilities through an interactive terminal interface. **Powered by Anthropic's Claude 3.5 Sonnet 4.**

## 🚀 Features

- **Natural Language Queries**: Ask questions about your data in plain English
- **Multi-Database Support**: Connect to three PostgreSQL databases simultaneously
- **Interactive CLI**: Beautiful terminal interface with colored output and spinners
- **Cross-Database Analysis**: Query and analyze data across multiple databases
- **LangChain Integration**: Powered by Claude 3.5 Sonnet 4 for intelligent SQL generation
- **Real-time Interaction**: Switch between databases and execute queries on the fly

## 📊 Database Architecture

The application connects to four specialized PostgreSQL databases:

1. **Private Data Database**: User data, events, and business metrics
2. **Session Database**: User sessions, chat conversations, and messages
3. **Knowledge Database**: Documents, embeddings, and AI-generated insights
4. **Anonymize Database**: Data anonymization, masking rules, and audit logs

## 🛠️ Installation

1. **Clone and install dependencies:**
   ```bash
   npm install
   ```

2. **Set up environment variables:**
   ```bash
   cp .env.example .env
   ```
   
   Edit `.env` with your configuration:
   ```env
   ANTHROPIC_API_KEY=your_anthropic_api_key_here
   
   # Database connections for each of the four databases
   PRIVATEDATA_DB_HOST=localhost
   PRIVATEDATA_DB_PORT=5432
   PRIVATEDATA_DB_NAME=privatedata_db
   PRIVATEDATA_DB_USER=postgres
   PRIVATEDATA_DB_PASSWORD=your_password
   
   # ... (similar for SESSION_DB, KNOWLEDGE_DB, and ANONYMIZE_DB)
   ```

3. **Set up PostgreSQL databases:**
   - Create four PostgreSQL databases: `privatedata_db`, `session_db`, `knowledge_db`, `anonymize_db`
   - Ensure your PostgreSQL user has access to all four databases

4. **Initialize database schemas and sample data:**
   ```bash
   npm run setup
   ```

## 🚀 Usage

Start the interactive CLI:
```bash
npm start
```

### Natural Language Queries
Simply type your questions:
```
[privatedata]> How many users do we have?
[privatedata]> Show me all premium users
[privatedata]> What's our revenue this month?
```

### CLI Commands

#### Database Commands
- `/switch <database>` - Switch to privatedata, session, knowledge, or anonymize database
- `/current` - Show current database
- `/tables [database]` - Show table information
- `/query-all <question>` - Query all databases with the same question
- `/cross-db <question>` - Perform cross-database analysis
- `/raw <sql>` - Execute raw SQL query

#### System Commands
- `/help` - Show help message
- `/status` - Show system status
- `/clear` - Clear screen
- `/exit` - Exit application

### Example Interactions

```bash
# Switch databases
[privatedata]> /switch session
Switched to session database

# Query current database
[session]> How many active chat conversations are there?

# Query all databases
[session]> /query-all show me recent activity

# Cross-database analysis
[session]> /cross-db analyze user engagement across all systems

# Raw SQL query
[privatedata]> /raw SELECT COUNT(*) FROM users WHERE subscription_type = 'premium'
```

## 🏗️ Project Structure

```
src/
├── config/
│   └── database.js          # Database connection management
├── agents/
│   ├── databaseAgent.js     # Individual database LangChain agents
│   └── agentManager.js      # Multi-database agent coordinator
├── cli/
│   └── interface.js         # Interactive terminal interface
├── setup.js                 # Database setup script
└── index.js                 # Main application entry point
```

## 🔧 Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `ANTHROPIC_API_KEY` | Anthropic API key for Claude 3.5 Sonnet 4 | Required |
| `PRIVATEDATA_DB_*` | Private data database connection | localhost:5432 |
| `SESSION_DB_*` | Session database connection | localhost:5432 |
| `KNOWLEDGE_DB_*` | Knowledge database connection | localhost:5432 |
| `ANONYMIZE_DB_*` | Anonymize database connection | localhost:5432 |

### Database Schemas

The setup script creates sample schemas with:

**Private Data Database:**
- `users` - User information and subscription data
- `events` - User activity events
- `metrics` - Business metrics and KPIs

**Session Database:**
- `user_sessions` - Active user sessions
- `chat_conversations` - Chat conversation metadata
- `chat_messages` - Individual chat messages

**Knowledge Database:**
- `documents` - Document storage
- `embeddings` - Vector embeddings for semantic search
- `insights` - AI-generated insights and analysis

**Anonymize Database:**
- `anonymized_users` - User anonymization mappings
- `data_masking_rules` - Data masking and anonymization rules
- `anonymization_logs` - Audit logs for anonymization operations

## 🤖 AI Capabilities

- **Natural Language to SQL**: Convert plain English questions to SQL queries using Claude 3.5 Sonnet 4
- **Schema Understanding**: Automatically understands table relationships
- **Cross-Database Insights**: Analyze relationships between different databases
- **Error Handling**: Intelligent error messages and query suggestions
- **Context Awareness**: Maintains conversation context for follow-up questions

## 🛡️ Error Handling

The application includes comprehensive error handling:
- Database connection failures
- Invalid SQL queries
- Anthropic API errors
- Graceful shutdown on interruption

## 📝 Development

### Scripts
- `npm start` - Start the application
- `npm run dev` - Start with file watching
- `npm run setup` - Initialize databases

### Adding New Databases
1. Add configuration to `src/config/database.js`
2. Update `AgentManager` to include the new database
3. Add schema to `src/setup.js`

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## 📄 License

MIT License - see LICENSE file for details

## 🆘 Troubleshooting

### Common Issues

**Database Connection Failed:**
- Verify PostgreSQL is running
- Check database credentials in `.env`
- Ensure databases exist

**Anthropic API Errors:**
- Verify `ANTHROPIC_API_KEY` is set correctly
- Check API key has sufficient credits
- Ensure network connectivity

**Permission Errors:**
- Verify database user has proper permissions
- Check file permissions for `.env`

### Getting Help

If you encounter issues:
1. Check the error messages in the terminal
2. Verify your `.env` configuration
3. Ensure all databases are accessible
4. Check the troubleshooting section above

---

**Happy Querying with Claude! 🎉**
