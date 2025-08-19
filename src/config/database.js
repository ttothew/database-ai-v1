import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

// Database configurations
const dbConfigs = {
  privatedata: {
    host: process.env.PRIVATEDATA_DB_HOST || 'localhost',
    port: process.env.PRIVATEDATA_DB_PORT || 5432,
    database: process.env.PRIVATEDATA_DB_NAME || 'privatedata_db',
    user: process.env.PRIVATEDATA_DB_USER || 'postgres',
    password: process.env.PRIVATEDATA_DB_PASSWORD,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  },
  session: {
    host: process.env.SESSION_DB_HOST || 'localhost',
    port: process.env.SESSION_DB_PORT || 5432,
    database: process.env.SESSION_DB_NAME || 'session_db',
    user: process.env.SESSION_DB_USER || 'postgres',
    password: process.env.SESSION_DB_PASSWORD,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  },
  knowledge: {
    host: process.env.KNOWLEDGE_DB_HOST || 'localhost',
    port: process.env.KNOWLEDGE_DB_PORT || 5432,
    database: process.env.KNOWLEDGE_DB_NAME || 'knowledge_db',
    user: process.env.KNOWLEDGE_DB_USER || 'postgres',
    password: process.env.KNOWLEDGE_DB_PASSWORD,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  },
  anonymize: {
    host: process.env.ANONYMIZE_DB_HOST || 'localhost',
    port: process.env.ANONYMIZE_DB_PORT || 5432,
    database: process.env.ANONYMIZE_DB_NAME || 'anonymize_db',
    user: process.env.ANONYMIZE_DB_USER || 'postgres',
    password: process.env.ANONYMIZE_DB_PASSWORD,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  }
};

// Connection pools
const pools = {};

export async function initializeDatabases() {
  try {
    // Connect to all databases for application use
    for (const [dbName, config] of Object.entries(dbConfigs)) {
      pools[dbName] = new Pool(config);
      
      // Test connection
      const client = await pools[dbName].connect();
      await client.query('SELECT NOW()');
      client.release();
      
      console.log(`✅ Connected to ${dbName} database`);
    }
    
    console.log(`ℹ️  All databases connected. Private data database excluded from LangChain access for security.`);
    return true;
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
    return false;
  }
}

// Get databases that LangChain agents can access
export function getLangChainDatabases() {
  return ['session', 'knowledge', 'anonymize'];
}

export function getPool(dbName) {
  if (!pools[dbName]) {
    throw new Error(`Database pool for '${dbName}' not found`);
  }
  return pools[dbName];
}

export async function query(dbName, text, params) {
  const pool = getPool(dbName);
  const client = await pool.connect();
  
  try {
    const result = await client.query(text, params);
    return result;
  } finally {
    client.release();
  }
}

export async function closeDatabases() {
  for (const [dbName, pool] of Object.entries(pools)) {
    await pool.end();
    console.log(`🔌 Closed ${dbName} database connection`);
  }
}
