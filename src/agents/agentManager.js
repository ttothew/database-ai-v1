import DatabaseAgent from './databaseAgent.js';
import { ChatAnthropic } from '@langchain/anthropic';
import { getLangChainDatabases } from '../config/database.js';

class AgentManager {
  constructor() {
    this.agents = {};
    this.llm = new ChatAnthropic({
      temperature: 0.3,
      modelName: 'claude-3-5-sonnet-20241022',
      anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    });
    this.currentDatabase = 'session';
  }

  async initializeAgents() {
    const databases = getLangChainDatabases();
    
    console.log('🚀 Initializing database agents with Claude Sonnet 4...');
    
    try {
      for (const dbName of databases) {
        const agent = new DatabaseAgent(dbName);
        await agent.initialize();
        this.agents[dbName] = agent;
        console.log(`🤖 Initialized ${dbName} database agent with Claude Sonnet 4`);
      }
      
      console.log('✅ All database agents initialized successfully with Claude');
      return true; // Return success
    } catch (error) {
      console.error('❌ Failed to initialize agents:', error.message);
      return false; // Return failure
    }
  }

  async queryDatabase(dbName, question) {
    if (!this.agents[dbName]) {
      throw new Error(`Agent for database '${dbName}' not found`);
    }

    return await this.agents[dbName].query(question);
  }

  async queryCurrentDatabase(question) {
    return await this.queryDatabase(this.currentDatabase, question);
  }

  async queryAllDatabases(question) {
    const results = {};
    
    for (const dbName of Object.keys(this.agents)) {
      try {
        results[dbName] = await this.queryDatabase(dbName, question);
      } catch (error) {
        results[dbName] = {
          success: false,
          error: error.message,
          database: dbName
        };
      }
    }
    
    return results;
  }

  async crossDatabaseQuery(question) {
    const databases = getLangChainDatabases(); // Only query AI-accessible databases
    const results = [];
    
    // Query each database
    for (const dbName of databases) {
      try {
        const result = await this.queryDatabase(dbName, question);
        results.push({
          database: dbName,
          result: result,
          success: true
        });
      } catch (error) {
        results.push({
          database: dbName,
          error: error.message,
          success: false
        });
      }
    }
    
    // Analyze results across databases using Claude
    const prompt = `
    You are analyzing query results from multiple PostgreSQL databases. Here are the results:
    
    ${results.map(r => `
    Database: ${r.database}
    ${r.success ? `Result: ${r.result}` : `Error: ${r.error}`}
    `).join('\n')}
    
    Original Question: ${question}
    
    Please provide a comprehensive analysis that:
    1. Synthesizes information from the session, knowledge, and anonymize databases
    2. Identifies patterns, relationships, or insights across databases
    3. Provides a clear, actionable answer to the original question
    4. Notes any limitations or areas needing more data
    
    Focus on practical insights and actionable recommendations.
    `;

    try {
      const response = await this.llm.invoke(prompt);
      return {
        success: true,
        analysis: response.content,
        results
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  setCurrentDatabase(dbName) {
    if (!this.agents[dbName]) {
      throw new Error(`Database '${dbName}' not found`);
    }
    this.currentDatabase = dbName;
    return `Switched to ${dbName} database`;
  }

  getCurrentDatabase() {
    return this.currentDatabase;
  }

  getAvailableDatabases() {
    return Object.keys(this.agents);
  }

  async getTableInfo(dbName) {
    if (!this.agents[dbName]) {
      throw new Error(`Agent for database '${dbName}' not found`);
    }
    
    return await this.agents[dbName].getTableInfo();
  }

  async executeRawQuery(dbName, query) {
    if (!this.agents[dbName]) {
      throw new Error(`Agent for database '${dbName}' not found`);
    }
    
    return await this.agents[dbName].executeRawQuery(query);
  }
}

export default AgentManager;
