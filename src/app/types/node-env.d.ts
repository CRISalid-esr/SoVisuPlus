declare namespace NodeJS {
  export interface ProcessEnv {
    NEXT_PUBLIC_SUPPORTED_LOCALES: string
    PERSPECTIVE_ROLES_FILTER: string
    NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER: string
    DATABASE_URL: string
    DATABASE_URL_TEST: string
    KEYCLOAK_CLIENT_ID: string
    KEYCLOAK_CLIENT_SECRET: string
    KEYCLOAK_ISSUER: string
    KEYCLOAK_PUBLIC_URL: string
    JWT_TOKEN_EXPIRATION_HOURS: string
    AMQP_USER: string
    AMQP_PASSWORD: string
    AMQP_HOST: string
    AMQP_PORT: string
    AMQP_QUEUE_NAME: string
    AMQP_EXCHANGE_NAME: string
    GRAPHQL_ENDPOINT_ENABLED: string
    GRAPHQL_ENDPOINT_URL: string
    GRAPHQL_API_KEY_ENABLED: string
    GRAPHQL_API_KEY: string
    NEXT_PUBLIC_ORCID_URL: string
    NEXT_PUBLIC_ORCID_CLIENT_ID: string
    ORCID_CLIENT_SECRET: string
    NEXT_PUBLIC_BASE_URL: string
    NEXT_PUBLIC_CAS_URL: string
    ORCID_SCOPES: string
    NEXT_PUBLIC_INSTITUTION_NAME: string
  }
}
