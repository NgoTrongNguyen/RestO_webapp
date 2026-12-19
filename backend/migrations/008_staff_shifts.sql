CREATE TABLE shift_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id uuid NOT NULL REFERENCES user_accounts(id),
    work_date date NOT NULL,
    start_time time NOT NULL,
    end_time time NOT NULL,
    status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
    created_by uuid NOT NULL REFERENCES user_accounts(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (end_time > start_time)
);
CREATE INDEX shift_assignments_date_idx ON shift_assignments(work_date, start_time);
CREATE INDEX shift_assignments_account_date_idx ON shift_assignments(account_id, work_date);

CREATE TABLE staff_notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id uuid NOT NULL REFERENCES user_accounts(id),
    shift_id uuid REFERENCES shift_assignments(id) ON DELETE SET NULL,
    title text NOT NULL,
    message text NOT NULL,
    is_read boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX staff_notifications_account_idx ON staff_notifications(account_id, created_at DESC);
