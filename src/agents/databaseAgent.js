import { ChatAnthropic } from '@langchain/anthropic';
import { SqlDatabase } from 'langchain/sql_db';
import { createSqlAgent, SqlToolkit } from 'langchain/agents/toolkits/sql';
import { AgentExecutor } from 'langchain/agents';
import { getPool } from '../config/database.js';

class DatabaseAgent {
  constructor(dbName) {
    this.dbName = dbName;
    this.llm = new ChatAnthropic({
      temperature: 0,
      modelName: 'claude-3-5-sonnet-20241022',
      anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    });
    this.agent = null;
    this.database = null;
  }

  async initialize() {
    try {
      const pool = getPool(this.dbName);
      
      // Create SQL database instance
      this.database = await SqlDatabase.fromOptionsParams({
        appDataSourceOptions: {
          type: 'postgres',
          host: pool.options.host,
          port: pool.options.port,
          username: pool.options.user,
          password: pool.options.password,
          database: pool.options.database,
        },
      });

      // Create SQL toolkit
      const toolkit = new SqlToolkit(this.database, this.llm);
      
      // Create SQL agent
      this.agent = createSqlAgent(this.llm, toolkit, {
        verbose: true,
        agentType: 'openai-functions',
      });

      console.log(`🤖 Initialized ${this.dbName} database agent with Claude Sonnet 4`);
      return true;
    } catch (error) {
      console.error(`❌ Failed to initialize ${this.dbName} agent:`, error.message);
      return false;
    }
  }

  async query(question) {
    if (!this.agent) {
      throw new Error(`Agent for ${this.dbName} not initialized`);
    }

    try {
      const result = await this.agent.call({ input: question });
      return {
        success: true,
        result: result.output,
        database: this.dbName
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        database: this.dbName
      };
    }
  }

  async getTableInfo() {
    if (!this.database) {
      throw new Error(`Database connection for ${this.dbName} not initialized`);
    }

    try {
      const tableInfo = await this.database.getTableInfo();
      return tableInfo;
    } catch (error) {
      console.error(`Error getting table info for ${this.dbName}:`, error.message);
      return null;
    }
  }

  async executeRawQuery(query) {
    if (!this.database) {
      throw new Error(`Database connection for ${this.dbName} not initialized`);
    }

    try {
      const result = await this.database.run(query);
      return {
        success: true,
        result,
        database: this.dbName
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        database: this.dbName
      };
    }
  }
}

export default DatabaseAgent;
