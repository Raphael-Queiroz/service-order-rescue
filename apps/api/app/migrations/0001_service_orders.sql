CREATE SEQUENCE service_order_number_seq AS integer START WITH 1043;

CREATE TABLE service_orders (
    number integer PRIMARY KEY DEFAULT nextval('service_order_number_seq'),
    customer_name varchar(100) NOT NULL CHECK (btrim(customer_name) <> ''),
    equipment varchar(120) NOT NULL CHECK (btrim(equipment) <> ''),
    reported_issue varchar(2000) NOT NULL CHECK (btrim(reported_issue) <> ''),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'completed')),
    technician_name varchar(100),
    work_performed varchar(2000) NOT NULL DEFAULT '',
    print_test_done boolean NOT NULL DEFAULT false,
    test_result varchar(2000) NOT NULL DEFAULT '',
    photo_bytes bytea,
    photo_content_type text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    completed_at timestamptz,
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    CHECK ((photo_bytes IS NULL) = (photo_content_type IS NULL)),
    CHECK (photo_content_type IN ('image/jpeg', 'image/png')),
    CHECK (octet_length(photo_bytes) <= 2097152),
    CHECK ((status = 'open') = (started_at IS NULL)),
    CHECK ((started_at IS NULL) = (technician_name IS NULL)),
    CHECK ((status = 'completed') = (completed_at IS NOT NULL)),
    CHECK (status <> 'completed' OR (
        btrim(work_performed) <> '' AND print_test_done AND btrim(test_result) <> ''
    ))
);

ALTER SEQUENCE service_order_number_seq OWNED BY service_orders.number;
CREATE INDEX service_orders_updated_idx ON service_orders (updated_at DESC, number DESC);
