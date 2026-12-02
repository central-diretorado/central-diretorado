/**
 * Tabelas do Better Auth (usuários, sessões, contas, unidades, membros, convites, limite de tentativas).
 *
 * Origem: gerado por `npm run auth:gerar-schema -w @central/api` (CLI do Better Auth 1.7) e ajustado
 * à mão em UM ponto: todas as datas usam `timestamptz` (com fuso). O gerado usa `timestamp` sem fuso,
 * que grava a hora "de parede" do servidor e quebra quando máquinas/containers têm fusos diferentes.
 *
 * Ao atualizar o Better Auth ou mudar plugins: gere de novo em um arquivo temporário, compare com este,
 * traga as diferenças mantendo o ajuste acima e gere a migração (npm run banco:gerar-migracao).
 *
 * Os nomes ficam em inglês (como o Better Auth espera) para casar com a documentação da biblioteca.
 * Estas tabelas NÃO têm RLS: o Better Auth precisa achar usuário por e-mail no login, antes de existir
 * unidade selecionada. O acesso a elas passa sempre pelas regras do Better Auth (ver docs/dados/modelo.md).
 * "organization" é a UNIDADE do nosso domínio.
 */
import { relations, sql } from 'drizzle-orm';
import { bigint, boolean, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

const comFuso = { withTimezone: true } as const;

export const user = pgTable('user', {
  id: uuid('id')
    .default(sql`pg_catalog.gen_random_uuid()`)
    .primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').default(false).notNull(),
  image: text('image'),
  createdAt: timestamp('created_at', comFuso).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', comFuso)
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const session = pgTable(
  'session',
  {
    id: uuid('id')
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    expiresAt: timestamp('expires_at', comFuso).notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestamp('created_at', comFuso).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', comFuso)
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    activeOrganizationId: text('active_organization_id'),
  },
  (table) => [index('session_userId_idx').on(table.userId)],
);

export const account = pgTable(
  'account',
  {
    id: uuid('id')
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', comFuso),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', comFuso),
    scope: text('scope'),
    /** Hash Argon2id (nunca a senha). Ver src/modulos/acesso/senha.ts. */
    password: text('password'),
    createdAt: timestamp('created_at', comFuso).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', comFuso)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index('account_userId_idx').on(table.userId)],
);

export const verification = pgTable(
  'verification',
  {
    id: uuid('id')
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', comFuso).notNull(),
    createdAt: timestamp('created_at', comFuso).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', comFuso)
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index('verification_identifier_idx').on(table.identifier)],
);

/** Unidade (no Better Auth: "organization"). */
export const organization = pgTable('organization', {
  id: uuid('id')
    .default(sql`pg_catalog.gen_random_uuid()`)
    .primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  logo: text('logo'),
  createdAt: timestamp('created_at', comFuso).notNull(),
  metadata: text('metadata'),
});

/** Vínculo usuário x unidade, com o papel (diretora, administrador, consultora). */
export const member = pgTable(
  'member',
  {
    id: uuid('id')
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: text('role').default('member').notNull(),
    createdAt: timestamp('created_at', comFuso).notNull(),
  },
  (table) => [index('member_organizationId_idx').on(table.organizationId), index('member_userId_idx').on(table.userId)],
);

export const invitation = pgTable(
  'invitation',
  {
    id: uuid('id')
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    role: text('role'),
    status: text('status').default('pending').notNull(),
    expiresAt: timestamp('expires_at', comFuso).notNull(),
    createdAt: timestamp('created_at', comFuso).defaultNow().notNull(),
    inviterId: uuid('inviter_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (table) => [
    index('invitation_organizationId_idx').on(table.organizationId),
    index('invitation_email_idx').on(table.email),
  ],
);

/** Contadores do limite de tentativas do Better Auth (compartilhados entre instâncias da API). */
export const rateLimit = pgTable('rate_limit', {
  id: uuid('id')
    .default(sql`pg_catalog.gen_random_uuid()`)
    .primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  members: many(member),
  invitations: many(invitation),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, { fields: [session.userId], references: [user.id] }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, { fields: [account.userId], references: [user.id] }),
}));

export const organizationRelations = relations(organization, ({ many }) => ({
  members: many(member),
  invitations: many(invitation),
}));

export const memberRelations = relations(member, ({ one }) => ({
  organization: one(organization, { fields: [member.organizationId], references: [organization.id] }),
  user: one(user, { fields: [member.userId], references: [user.id] }),
}));

export const invitationRelations = relations(invitation, ({ one }) => ({
  organization: one(organization, {
    fields: [invitation.organizationId],
    references: [organization.id],
  }),
  user: one(user, { fields: [invitation.inviterId], references: [user.id] }),
}));
