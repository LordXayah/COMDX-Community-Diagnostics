-- The amendment offers no free check-ups or sign-up bonus points, and sets the test prices.
UPDATE packages SET inclusions = (
  SELECT coalesce(jsonb_agg(item ORDER BY position), '[]'::jsonb)
  FROM jsonb_array_elements_text(inclusions) WITH ORDINALITY AS t(item, position)
  WHERE item !~* 'free.*check-?ups?|check-?ups per member|bonus medicine points'
) WHERE inclusions::text ~* 'free[^"]*check-?up|check-?ups per member|bonus medicine points';
UPDATE packages SET description = 'A year of care and savings on diagnostic services.'
  WHERE description ~* 'free (doctor )?check-?ups';

-- Only the original sample prices are replaced, so a price staff have since changed is kept.
UPDATE services SET price = 250 WHERE name = 'Complete Blood Count' AND price IN (480, 450);
UPDATE services SET price = 400 WHERE name = '12-Lead ECG' AND price IN (700, 680);
