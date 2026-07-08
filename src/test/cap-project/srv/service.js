const cds = require('@sap/cds')

/**
 * Custom handlers used by the integration tests to prove that queries routed
 * through the service (via TypedCQL's `queryApi` constructor argument) trigger
 * CAP service handlers, whereas direct `cds.db` queries do not.
 */
module.exports = cds.service.impl(function () {
  // Tag every Books row read through the service so tests can detect that the
  // after-READ handler executed.
  this.after('READ', 'Books', rows => {
    for (const row of Array.isArray(rows) ? rows : [rows]) {
      if (row) row.readByService = true
    }
  })

  // Default the title on inserts routed through the service.
  this.before('CREATE', 'Books', req => {
    if (req.data && req.data.title === undefined) req.data.title = 'Untitled (via service)'
  })
})
