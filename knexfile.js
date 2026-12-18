
/**
 * @type { Object.<string, import("knex").Knex.Config> }
 */
module.exports = {
    development: {
        client: 'mssql',
        connection: {
            server: process.env.DB_HOST || '127.0.0.1',
            port: 1433,
            user: 'sa',
            password: process.env.DB_PASSWORD,
            database: process.env.DB_NAME || 'PayLInk',
            options: {
                encrypt: false,
                trustServerCertificate: true
            }
        },
        pool: {
            min: 0,
            max: 10
        },
        migrations: {
            directory: './migrations',
            tableName: 'knex_migrations'
        }
    }
};
