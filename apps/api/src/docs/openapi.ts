export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'MarketSphere Commerce API',
    version: '1.0.0',
    description: 'Multi-Vendor Commerce, Inventory & Order Platform REST API (Assessment 13)',
  },
  servers: [{ url: '/api/v1', description: 'API v1' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  paths: {
    '/health': {
      get: {
        summary: 'Liveness & readiness health check',
        responses: { '200': { description: 'Service is healthy' } },
      },
    },
    '/auth/register': {
      post: {
        summary: 'Register a new customer or seller account',
        responses: { '201': { description: 'User created' }, '409': { description: 'Email exists' } },
      },
    },
    '/auth/login': {
      post: {
        summary: 'Authenticate and receive JWT access + refresh tokens',
        responses: { '200': { description: 'Authenticated' }, '401': { description: 'Invalid credentials' } },
      },
    },
    '/catalog/products': {
      get: {
        summary: 'Search and filter published products (paginated)',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'category', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
        ],
        responses: { '200': { description: 'Paginated product list' } },
      },
    },
    '/sellers/onboard': {
      post: {
        summary: 'Submit seller onboarding profile',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Seller onboarding submitted' } },
      },
    },
    '/cart/items': {
      post: {
        summary: 'Add or update SKU quantity in customer cart',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Cart item updated' }, '409': { description: 'Insufficient stock' } },
      },
    },
    '/checkout': {
      post: {
        summary: 'Idempotent checkout with atomic stock reservation & order creation',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Order created & stock reserved' }, '409': { description: 'Out of stock' } },
      },
    },
    '/orders': {
      get: {
        summary: 'List orders scoped by caller role (customer privacy / seller isolation)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Orders list' } },
      },
    },
    '/payments/webhook': {
      post: {
        summary: 'Signed payment provider webhook with event deduplication',
        parameters: [{ name: 'x-webhook-signature', in: 'header', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Event processed or deduplicated' }, '401': { description: 'Invalid signature' } },
      },
    },
    '/shipping': {
      post: {
        summary: 'Create shipment label for an order',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Shipment created' } },
      },
    },
    '/shipping/webhook': {
      post: {
        summary: 'Signed shipping carrier tracking webhook',
        parameters: [{ name: 'x-webhook-signature', in: 'header', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Tracking updated' } },
      },
    },
    '/returns': {
      post: {
        summary: 'Customer requests order return',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Return requested' } },
      },
    },
    '/returns/{id}/refund': {
      post: {
        summary: 'Issue idempotent refund for return request',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Refund issued' } },
      },
    },
  },
};
