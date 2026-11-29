CREATE OR REPLACE FUNCTION public.synclass_update_own_full_name(p_full_name text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name text := btrim(p_full_name);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Ban chua dang nhap.';
  END IF;

  IF v_name IS NULL
     OR length(v_name) < 2
     OR length(v_name) > 80
     OR v_name ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Ho va ten khong hop le.';
  END IF;

  UPDATE public.profiles
  SET full_name = v_name
  WHERE id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Khong tim thay ho so.';
  END IF;

  RETURN v_name;
END;
$$;

REVOKE ALL
ON FUNCTION public.synclass_update_own_full_name(text)
FROM PUBLIC, anon;

GRANT EXECUTE
ON FUNCTION public.synclass_update_own_full_name(text)
TO authenticated;