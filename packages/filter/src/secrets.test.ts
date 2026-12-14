import { describe, expect, it } from 'vitest';
import { findSecret } from './secrets.js';

describe('findSecret', () => {
  it.each([
    ['My bank PIN is 4821', 'secret_value'],
    ['PIN: 0000', 'secret_value'],
    ['Her PIN number is 1234.', 'secret_value'],
    ['The wifi password is hunter2', 'secret_value'],
    ['password = "s3cret!"', 'secret_value'],
    ['Gmail one-time code 902114', 'secret_value'],
    ['CVV 123', 'secret_value'],
    ['Card 4111 1111 1111 1111', 'card_number'],
    ['Pays with 5500-0000-0000-0004', 'card_number'],
    ['Uses 378282246310005 for travel', 'card_number'],
    ['Key sk-proj-abcdefghijklmnopqrstuvwxyz123456', 'api_key'],
    ['AKIAIOSFODNN7EXAMPLE is the deploy key', 'api_key'],
    ['SSN 123-45-6789', 'us_ssn'],
    ['Her passport number is X1234567', 'id_number'],
    ['Passport: K 4521 8890', 'id_number'],
    ['Aadhaar 1234 5678 9012', 'id_number'],
    ['Bank account number: 12345678', 'id_number'],
    ['Driving licence no. DL-0420110012345', 'id_number'],
    ['IBAN GB33BUKB20201555555555', 'id_number'],
  ])('finds the secret in %j', (statement, kind) => {
    expect(findSecret(statement)).toBe(kind);
  });

  it.each([
    'Loves gardening',
    'Forgot her password again last week',
    'Her password is long.',
    'Wants to pin the photos to the wall',
    'Has a card ending 4242',
    'Banks with Chase',
    'Was born in 1962 and moved in 1990',
    'Ran a marathon in 3:45:12',
    'Phone number is long gone',
    'Tracking number 1234567890123',
    'Ordered 2 pizzas for 4 people',
    'Is saving 1000 dollars a month',
    'Wrote 1234-5678 on the form',
    'Has a passport',
    'Renewed her passport in March',
    'Passport photos are in the drawer',
    'Her account is @sam_1984',
    'Account ending soon',
    'Licence plate starts with KA',
    'Got her driving licence in 2019',
    'ID was checked at the door',
  ])('leaves %j to the model', (statement) => {
    expect(findSecret(statement)).toBeUndefined();
  });
});
