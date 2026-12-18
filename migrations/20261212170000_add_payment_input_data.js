exports.up = async function (knex) {
    const exists = await knex.schema.hasColumn('payments', 'input_data');
    if (!exists) {
        await knex.schema.alterTable('payments', (table) => {
            table.specificType('input_data', 'NVARCHAR(MAX)').nullable();
        });
    }
};

exports.down = async function (knex) {
    const exists = await knex.schema.hasColumn('payments', 'input_data');
    if (exists) {
        await knex.schema.alterTable('payments', (table) => table.dropColumn('input_data'));
    }
};
