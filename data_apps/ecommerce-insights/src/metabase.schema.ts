function pickFields<TFields extends object, TKey extends keyof TFields>(
  table: { fields: TFields },
  keys: readonly TKey[],
  options?: { sourceFieldId?: number },
): Pick<TFields, TKey> {
  return Object.fromEntries(keys.map((key) => {
    const field = table.fields[key] as { tableId?: number };
    if (options?.sourceFieldId == null) {
      return [key, field];
    }
    const { tableId, ...joinedField } = field;

    return [key, { ...joinedField, sourceFieldId: options.sourceFieldId }];
  })) as Pick<TFields, TKey>;
}

export const orders = {
  /* metadata: { "description": "Confirmed Sample Company orders for a product, from a user.", "databaseName": "Sample Database", "tableName": "ORDERS" } */
  type: "table",
  id: 2,
  name: "Orders",
  fields: {
    createdAt: {
      /* metadata: { "displayName": "Created At", "description": "The date and time an order was submitted.", "baseType": "type/DateTime", "semanticType": "type/CreationTimestamp" } */
      type: "column",
      name: "CREATED_AT",
      slug: "created_at",
      jsType: "Date",
      fieldId: 13,
      tableId: 2
    },
    discount: {
      /* metadata: { "displayName": "Discount", "description": "Discount amount.", "baseType": "type/Float", "semanticType": "type/Discount" } */
      type: "column",
      name: "DISCOUNT",
      slug: "discount",
      jsType: "number",
      fieldId: 3,
      tableId: 2
    },
    id: {
      /* metadata: { "displayName": "ID", "description": "This is a unique ID for the product. It is also called the “Invoice number” or “Confirmation number” in customer facing emails and screens.", "baseType": "type/BigInteger", "semanticType": "type/PK" } */
      type: "column",
      name: "ID",
      slug: "id",
      jsType: "number",
      fieldId: 9,
      tableId: 2
    },
    productId: {
      /* metadata: { "displayName": "Product ID", "description": "The product ID. This is an internal identifier for the product, NOT the SKU.", "baseType": "type/Integer", "semanticType": "type/FK" } */
      type: "column",
      name: "PRODUCT_ID",
      slug: "product_id",
      jsType: "number",
      fieldId: 14,
      tableId: 2
    },
    quantity: {
      /* metadata: { "displayName": "Quantity", "description": "Number of products bought.", "baseType": "type/Integer", "semanticType": "type/Quantity" } */
      type: "column",
      name: "QUANTITY",
      slug: "quantity",
      jsType: "number",
      fieldId: 2,
      tableId: 2
    },
    subtotal: {
      /* metadata: { "displayName": "Subtotal", "description": "The raw, pre-tax cost of the order. Note that this might be different in the future from the product price due to promotions, credits, etc.", "baseType": "type/Float" } */
      type: "column",
      name: "SUBTOTAL",
      slug: "subtotal",
      jsType: "number",
      fieldId: 10,
      tableId: 2
    },
    tax: {
      /* metadata: { "displayName": "Tax", "description": "This is the amount of local and federal taxes that are collected on the purchase. Note that other governmental fees on some products are not included here, but instead are accounted for in the subtotal.", "baseType": "type/Float" } */
      type: "column",
      name: "TAX",
      slug: "tax",
      jsType: "number",
      fieldId: 6,
      tableId: 2
    },
    total: {
      /* metadata: { "displayName": "Total", "description": "The total billed amount.", "baseType": "type/Float" } */
      type: "column",
      name: "TOTAL",
      slug: "total",
      jsType: "number",
      fieldId: 5,
      tableId: 2
    },
    userId: {
      /* metadata: { "displayName": "User ID", "description": "The id of the user who made this order. Note that in some cases where an order was created on behalf of a customer who phoned the order in, this might be the employee who handled the request.", "baseType": "type/Integer", "semanticType": "type/FK" } */
      type: "column",
      name: "USER_ID",
      slug: "user_id",
      jsType: "number",
      fieldId: 11,
      tableId: 2
    }
  }
} as const;

export const people = {
  /* metadata: { "description": "Information on the user accounts registered with Sample Company.", "databaseName": "Sample Database", "tableName": "PEOPLE" } */
  type: "table",
  id: 1,
  name: "People",
  fields: {
    address: {
      /* metadata: { "displayName": "Address", "description": "The street address of the account’s billing address", "baseType": "type/Text" } */
      type: "column",
      name: "ADDRESS",
      slug: "address",
      jsType: "string",
      fieldId: 51,
      tableId: 1
    },
    birthDate: {
      /* metadata: { "displayName": "Birth Date", "description": "The date of birth of the user", "baseType": "type/Date" } */
      type: "column",
      name: "BIRTH_DATE",
      slug: "birth_date",
      jsType: "Date",
      fieldId: 12,
      tableId: 1
    },
    city: {
      /* metadata: { "displayName": "City", "description": "The city of the account’s billing address", "baseType": "type/Text", "semanticType": "type/City" } */
      type: "column",
      name: "CITY",
      slug: "city",
      jsType: "string",
      fieldId: 53,
      tableId: 1
    },
    createdAt: {
      /* metadata: { "displayName": "Created At", "description": "The date the user record was created. Also referred to as the user’s \"join date\"", "baseType": "type/DateTime", "semanticType": "type/CreationTimestamp" } */
      type: "column",
      name: "CREATED_AT",
      slug: "created_at",
      jsType: "Date",
      fieldId: 50,
      tableId: 1
    },
    email: {
      /* metadata: { "displayName": "Email", "description": "The contact email for the account.", "baseType": "type/Text", "semanticType": "type/Email" } */
      type: "column",
      name: "EMAIL",
      slug: "email",
      jsType: "string",
      fieldId: 7,
      tableId: 1
    },
    id: {
      /* metadata: { "displayName": "ID", "description": "A unique identifier given to each user.", "baseType": "type/BigInteger", "semanticType": "type/PK" } */
      type: "column",
      name: "ID",
      slug: "id",
      jsType: "number",
      fieldId: 4,
      tableId: 1
    },
    latitude: {
      /* metadata: { "displayName": "Latitude", "description": "This is the latitude of the user on sign-up. It might be updated in the future to the last seen location.", "baseType": "type/Float", "semanticType": "type/Latitude" } */
      type: "column",
      name: "LATITUDE",
      slug: "latitude",
      jsType: "number",
      fieldId: 52,
      tableId: 1
    },
    longitude: {
      /* metadata: { "displayName": "Longitude", "description": "This is the longitude of the user on sign-up. It might be updated in the future to the last seen location.", "baseType": "type/Float", "semanticType": "type/Longitude" } */
      type: "column",
      name: "LONGITUDE",
      slug: "longitude",
      jsType: "number",
      fieldId: 58,
      tableId: 1
    },
    name: {
      /* metadata: { "displayName": "Name", "description": "The name of the user who owns an account", "baseType": "type/Text", "semanticType": "type/Name" } */
      type: "column",
      name: "NAME",
      slug: "name",
      jsType: "string",
      fieldId: 48,
      tableId: 1
    },
    password: {
      /* metadata: { "displayName": "Password", "description": "This is the salted password of the user. It should not be visible", "baseType": "type/Text" } */
      type: "column",
      name: "PASSWORD",
      slug: "password",
      jsType: "string",
      fieldId: 54,
      tableId: 1
    },
    source: {
      /* metadata: { "displayName": "Source", "description": "The channel through which we acquired this user. Valid values include: Affiliate, Facebook, Google, Organic and Twitter", "baseType": "type/Text", "semanticType": "type/Source" } */
      type: "column",
      name: "SOURCE",
      slug: "source",
      jsType: "string",
      fieldId: 30,
      tableId: 1
    },
    state: {
      /* metadata: { "displayName": "State", "description": "The state or province of the account’s billing address", "baseType": "type/Text", "semanticType": "type/State" } */
      type: "column",
      name: "STATE",
      slug: "state",
      jsType: "string",
      fieldId: 1,
      tableId: 1
    },
    zip: {
      /* metadata: { "displayName": "Zip", "description": "The postal code of the account’s billing address", "baseType": "type/Text", "semanticType": "type/ZipCode" } */
      type: "column",
      name: "ZIP",
      slug: "zip",
      jsType: "string",
      fieldId: 61,
      tableId: 1
    }
  }
} as const;

export const products = {
  /* metadata: { "description": "Includes a catalog of all the products ever sold by the famed Sample Company.", "databaseName": "Sample Database", "tableName": "PRODUCTS" } */
  type: "table",
  id: 3,
  name: "Products",
  fields: {
    category: {
      /* metadata: { "displayName": "Category", "description": "The type of product, valid values include: Doohicky, Gadget, Gizmo and Widget", "baseType": "type/Text", "semanticType": "type/Category" } */
      type: "column",
      name: "CATEGORY",
      slug: "category",
      jsType: "string",
      fieldId: 18,
      tableId: 3
    },
    createdAt: {
      /* metadata: { "displayName": "Created At", "description": "The date the product was added to our catalog.", "baseType": "type/DateTime", "semanticType": "type/CreationTimestamp" } */
      type: "column",
      name: "CREATED_AT",
      slug: "created_at",
      jsType: "Date",
      fieldId: 63,
      tableId: 3
    },
    ean: {
      /* metadata: { "displayName": "Ean", "description": "The international article number. A 13 digit number uniquely identifying the product.", "baseType": "type/Text" } */
      type: "column",
      name: "EAN",
      slug: "ean",
      jsType: "string",
      fieldId: 15,
      tableId: 3
    },
    id: {
      /* metadata: { "displayName": "ID", "description": "The numerical product number. Only used internally. All external communication should use the title or EAN.", "baseType": "type/BigInteger", "semanticType": "type/PK" } */
      type: "column",
      name: "ID",
      slug: "id",
      jsType: "number",
      fieldId: 8,
      tableId: 3
    },
    price: {
      /* metadata: { "displayName": "Price", "description": "The list price of the product. Note that this is not always the price the product sold for due to discounts, promotions, etc.", "baseType": "type/Float" } */
      type: "column",
      name: "PRICE",
      slug: "price",
      jsType: "number",
      fieldId: 44,
      tableId: 3
    },
    rating: {
      /* metadata: { "displayName": "Rating", "description": "The average rating users have given the product. This ranges from 1 - 5", "baseType": "type/Float", "semanticType": "type/Score" } */
      type: "column",
      name: "RATING",
      slug: "rating",
      jsType: "number",
      fieldId: 16,
      tableId: 3
    },
    title: {
      /* metadata: { "displayName": "Title", "description": "The name of the product as it should be displayed to customers.", "baseType": "type/Text", "semanticType": "type/Title" } */
      type: "column",
      name: "TITLE",
      slug: "title",
      jsType: "string",
      fieldId: 17,
      tableId: 3
    },
    vendor: {
      /* metadata: { "displayName": "Vendor", "description": "The source of the product.", "baseType": "type/Text", "semanticType": "type/Company" } */
      type: "column",
      name: "VENDOR",
      slug: "vendor",
      jsType: "string",
      fieldId: 34,
      tableId: 3
    }
  }
} as const;

export const numberOfOrders = {
  /* metadata: { "entityId": "8EdazRgPwfxdiltp7NCjS", "description": "Canonical metric for number of orders placed", "filters": [ "Created At is in the previous 3 years or this year" ], "sourceTable": { "databaseName": "Sample Database", "tableName": "ORDERS" } } */
  type: "metric",
  id: 19,
  name: "Number of Orders",
  sourceTableId: 2,
  mappedTableIds: [ 1, 2, 3 ],
  columns: [
    {
      /* metadata: { "displayName": "Count", "baseType": "type/Integer", "semanticType": "type/Quantity" } */
      type: "column",
      name: "count",
      jsType: "number"
    }
  ],
  dimensions: {
    people: /* @__PURE__ */ pickFields(people, [ "address", "birthDate", "city", "createdAt", "email", "id", "latitude", "longitude", "name", "password", "source", "state", "zip" ], { sourceFieldId: 11 }),
    products: /* @__PURE__ */ pickFields(products, [ "category", "createdAt", "ean", "id", "price", "rating", "title", "vendor" ], { sourceFieldId: 14 }),
    orders: /* @__PURE__ */ pickFields(orders, [ "createdAt", "discount", "id", "productId", "quantity", "subtotal", "tax", "total", "userId" ])
  }
} as const;

export const revenue = {
  /* metadata: { "entityId": "skXR69-dlhJST5C7Rd9nR", "description": "Canonical metric for revenue across all product lines", "filters": [ "Created At is in the previous 12 quarters or this quarter" ], "sourceTable": { "databaseName": "Sample Database", "tableName": "ORDERS" } } */
  type: "metric",
  id: 9,
  name: "Revenue",
  sourceTableId: 2,
  mappedTableIds: [ 1, 2, 3 ],
  columns: [
    {
      /* metadata: { "displayName": "Sum of Total", "baseType": "type/Float" } */
      type: "column",
      name: "sum",
      jsType: "number"
    }
  ],
  dimensions: {
    people: /* @__PURE__ */ pickFields(people, [ "address", "birthDate", "city", "createdAt", "email", "id", "latitude", "longitude", "name", "password", "source", "state", "zip" ], { sourceFieldId: 11 }),
    products: /* @__PURE__ */ pickFields(products, [ "category", "createdAt", "ean", "id", "price", "rating", "title", "vendor" ], { sourceFieldId: 14 }),
    orders: /* @__PURE__ */ pickFields(orders, [ "createdAt", "discount", "id", "productId", "quantity", "subtotal", "tax", "total", "userId" ])
  }
} as const;

export const schema = {
  schemaVersion: 3,
  generatedAt: "2026-12-02T03:21:34.449237854Z",
  metabase: {
    instanceUrl: "https://cherry-fathom.metabaseapp.com"
  },
  tables: {
    orders,
    people,
    products
  },
  metrics: {
    numberOfOrders,
    revenue
  }
} as const;
