CREATE TABLE user_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    username text NOT NULL UNIQUE,
    email text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    roles text[] NOT NULL CHECK (
        cardinality(roles) > 0 AND roles <@ ARRAY[
            'admin', 'manager', 'waiter', 'cashier', 'inventory_manager', 'customer'
        ]::text[]
    ),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'locked', 'deleted')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE auth_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id uuid NOT NULL REFERENCES user_accounts(id),
    token_hash text NOT NULL UNIQUE,
    user_agent text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT now() + interval '8 hours'
);
CREATE INDEX auth_sessions_account_idx ON auth_sessions(account_id, expires_at);

CREATE TABLE trusted_devices (
    account_id uuid NOT NULL REFERENCES user_accounts(id),
    device_hash text NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (account_id, device_hash)
);

CREATE TABLE verification_challenges (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES user_accounts(id),
    purpose text NOT NULL CHECK (purpose IN ('login', 'password_reset')),
    device_hash text NOT NULL,
    code_hash text NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes',
    used_at timestamptz
);
CREATE INDEX verification_challenges_account_idx ON verification_challenges(account_id);

CREATE TABLE account_audit_log (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id uuid REFERENCES user_accounts(id),
    subject_id uuid REFERENCES user_accounts(id),
    action text NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('success', 'failure')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE auth_rate_limits (
    scope text NOT NULL,
    identity_hash text NOT NULL,
    bucket bigint NOT NULL,
    attempts integer NOT NULL DEFAULT 1,
    PRIMARY KEY (scope, identity_hash)
);
