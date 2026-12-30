-- Crease Pulse: Safe Read-Only SQL Execution RPC for /api/ask-crease
-- Run this ONCE in Supabase Dashboard -> SQL Editor.
-- Enforces read-only transaction, 5s timeout, single SELECT/WITH, and 100-row cap.

CREATE OR REPLACE FUNCTION public.exec_readonly_sql(query_text text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  cleaned text;
  result jsonb;
BEGIN
  IF query_text IS NULL OR btrim(query_text) = '' THEN
    RAISE EXCEPTION 'Query cannot be empty.';
  END IF;

  -- Strip leading/trailing whitespace and a single trailing semicolon
  cleaned := regexp_replace(btrim(query_text), ';+\s*$', '');

  -- Strip SQL line & block comments before checking rules
  cleaned := regexp_replace(cleaned, '/\*[\s\S]*?\*/', ' ', 'g');
  cleaned := regexp_replace(cleaned, '--[^\n]*', ' ', 'g');
  cleaned := btrim(cleaned);

  -- Forbid stacked statements (any remaining semicolon)
  IF position(';' IN cleaned) > 0 THEN
    RAISE EXCEPTION 'Multiple SQL statements are forbidden.';
  END IF;

  -- Strictly require SELECT or WITH (CTE) at the start
  IF cleaned !~* '^(select|with)\s+' THEN
    RAISE EXCEPTION 'Only read-only SELECT queries are permitted.';
  END IF;

  -- Defense-in-depth blocklist for DML, DDL, privilege escalation, and system catalogs
  IF cleaned ~* '\m(insert|update|delete|merge|drop|alter|truncate|create|grant|revoke|copy|execute|call|do|vacuum|analyze|reindex|cluster|comment|lock|listen|notify|prepare|deallocate|discard|reset|set|show|pg_sleep|pg_read_file|pg_write_file|pg_ls_dir|dblink)\M' THEN
    RAISE EXCEPTION 'Forbidden SQL keyword detected.';
  END IF;

  IF cleaned ~* '\m(pg_catalog|information_schema|auth|storage|vault|supabase_functions)\s*\.' THEN
    RAISE EXCEPTION 'Access to system or protected schemas is forbidden.';
  END IF;

  -- Hard PostgreSQL engine-level guarantees: read-only + 5s timeout
  PERFORM set_config('transaction_read_only', 'on', true);
  PERFORM set_config('statement_timeout', '5000', true);

  -- Wrap the validated query and cap output at 100 rows as JSONB array
  EXECUTE format(
    'SELECT COALESCE(jsonb_agg(row_to_json(_crease_q)), ''[]''::jsonb) FROM (SELECT * FROM (%s) AS _crease_inner LIMIT 100) AS _crease_q',
    cleaned
  )
  INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.exec_readonly_sql(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.exec_readonly_sql(text) TO anon, authenticated, service_role;
