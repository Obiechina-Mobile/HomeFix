export type AdminCustomerSearchFields = {
  full_name: string | null;
  email: string | null;
  phone: string | null;
};

export function matchesAdminCustomerSearch(
  customer: AdminCustomerSearchFields,
  search: string,
) {
  const query = search.trim().toLocaleLowerCase();
  return (
    !query ||
    [customer.full_name, customer.email, customer.phone].some((value) =>
      value?.toLocaleLowerCase().includes(query),
    )
  );
}
