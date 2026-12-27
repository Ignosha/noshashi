export const messages = {
  OFAC_ADDRESS_MATCH: [
    "A payment address matches an OFAC SDN entry on this network.",
    "Una dirección del pago coincide con la lista SDN de la OFAC en esta red.",
    "Une adresse du paiement figure sur la liste SDN de l’OFAC pour ce réseau.",
  ],
  OFAC_NETWORK_REVIEW: [
    "An address matches an OFAC entry with a different or ambiguous network label.",
    "Una dirección coincide con una entrada de la OFAC con una red distinta o ambigua.",
    "Une adresse correspond à une entrée de l’OFAC dont le réseau diffère ou reste ambigu.",
  ],
  OFAC_LIMITED_COVERAGE: [
    "No exact OFAC SDN address match was found. Broader screening is still required.",
    "No se encontró una coincidencia exacta en la lista SDN de la OFAC. Se requieren más controles.",
    "Aucune correspondance exacte dans la liste SDN de l’OFAC. Des contrôles supplémentaires sont nécessaires.",
  ],
  OFAC_LIST_ONLY: [
    "Screened against published OFAC SDN addresses only. No exact match was found.",
    "Solo se comparó con las direcciones publicadas en la lista SDN de la OFAC. No hubo coincidencia exacta.",
    "Contrôle limité aux adresses publiées sur la liste SDN de l’OFAC. Aucune correspondance exacte.",
  ],
  SCREENING_UNAVAILABLE: [
    "Address screening could not be confirmed.",
    "No se pudo verificar la dirección.",
    "La vérification des adresses est indisponible.",
  ],
  ADDRESS_FLAGGED: [
    "Address screening flagged a party.",
    "El control de direcciones detectó un participante restringido.",
    "Une adresse a été signalée.",
  ],
  EXIT_DEPTH_UNCONFIRMED: [
    "Available exit liquidity could not be confirmed for this amount.",
    "No se pudo confirmar la liquidez de salida para este importe.",
    "La liquidité de sortie reste à confirmer.",
  ],
  HIGH_SLIPPAGE: [
    "Estimated exit price impact exceeds 1%.",
    "El impacto estimado en el precio de salida supera el 1 %.",
    "L’impact estimé dépasse 1 %.",
  ],
  UNVERIFIED_TOKEN: [
    "The token identity is unverified.",
    "La identidad del token no está verificada.",
    "L’identité du jeton reste à confirmer.",
  ],
  TOKEN_LOOKALIKE: [
    "The asset resembles a known token but its identity differs.",
    "El activo se parece a un token conocido pero su identidad es distinta.",
    "Ce jeton ressemble à un actif connu mais son identité diffère.",
  ],
  FREEZE_CAPABILITY: [
    "The issuer can freeze balances.",
    "El emisor puede congelar saldos.",
    "L’émetteur peut geler les soldes.",
  ],
  CLAWBACK_CAPABILITY: [
    "An authority can reclaim or move balances.",
    "Una autoridad puede recuperar o mover saldos.",
    "Une autorité peut récupérer les soldes.",
  ],
  BLACKLIST_CAPABILITY: [
    "The token supports address restrictions.",
    "El token admite restricciones de dirección.",
    "Le jeton peut restreindre des adresses.",
  ],
  UPGRADEABLE_CAPABILITY: [
    "The contract logic can change.",
    "La lógica del contrato puede cambiar.",
    "La logique du contrat peut changer.",
  ],
  TRANSFERS_DISABLED: [
    "Transfers are currently disabled.",
    "Las transferencias están desactivadas.",
    "Les transferts sont suspendus.",
  ],
  LEDGER_FRESHNESS_UNVERIFIED: [
    "A recent finalized ledger could not be confirmed.",
    "No se pudo confirmar un registro finalizado reciente.",
    "Aucun registre finalisé récent n’a pu être confirmé.",
  ],
  CONTROLS_UNAVAILABLE: [
    "Token controls could not be read.",
    "No se pudieron consultar los controles del token.",
    "Les contrôles du jeton sont indisponibles.",
  ],
  DESTINATION_UNAVAILABLE: [
    "The destination could not be checked.",
    "No se pudo comprobar el destino.",
    "La destination est impossible à vérifier.",
  ],
  DESTINATION_UNCONFIRMED: [
    "Destination readiness is uncertain.",
    "No se confirmó la disponibilidad del destino.",
    "La disponibilité du destinataire reste incertaine.",
  ],
  CODE_REVIEW_REQUIRED: [
    "Review the deployed code and control ABI.",
    "Revise el código desplegado y la ABI de control.",
    "Vérifiez le code déployé et son ABI de contrôle.",
  ],
  PAUSE_CAPABILITY: [
    "Transfers can be paused.",
    "Las transferencias se pueden pausar.",
    "Les transferts peuvent être suspendus.",
  ],
  MINT_AUTHORITY_ACTIVE: [
    "More tokens can be issued.",
    "Se pueden emitir más tokens.",
    "De nouveaux jetons peuvent être émis.",
  ],
  AUTHORIZATION_REQUIRED: [
    "Issuer authorization is required.",
    "Se requiere autorización del emisor.",
    "L’autorisation de l’émetteur est requise.",
  ],
  TOKEN_EXTENSION_REVIEW: [
    "Review the mint extensions.",
    "Revise las extensiones de emisión.",
    "Vérifiez les extensions du jeton.",
  ],
  ATA_EXTENSION_REVIEW: [
    "Review the token account extensions.",
    "Revise las extensiones de la cuenta.",
    "Vérifiez les extensions du compte.",
  ],
  ATA_MISSING: [
    "The associated token account is missing.",
    "Falta la cuenta de token asociada.",
    "Le compte de jeton associé est absent.",
  ],
  ATA_FROZEN: [
    "The associated token account is frozen.",
    "La cuenta de token asociada está congelada.",
    "Le compte de jeton associé est gelé.",
  ],
  ERC20_INTERFACE_UNCONFIRMED: [
    "The ERC-20 interface is unconfirmed.",
    "No se confirmó la interfaz ERC-20.",
    "L’interface ERC-20 reste à confirmer.",
  ],
  CONTROL_STATE_UNKNOWN: [
    "The current restrictions are unknown.",
    "Se desconocen las restricciones vigentes.",
    "Les restrictions actuelles sont inconnues.",
  ],
  POSSIBLE_DELEGATECALL: [
    "Review delegated contract execution.",
    "Revise la ejecución delegada del contrato.",
    "Vérifiez l’exécution déléguée du contrat.",
  ],
  INVALID_RECIPIENT: [
    "The recipient is invalid.",
    "El destinatario no es válido.",
    "Le destinataire est invalide.",
  ],
  TOKEN_ACCOUNT_RESTRICTED: [
    "The token restricts this account.",
    "El token restringe esta cuenta.",
    "Le jeton impose des restrictions à ce compte.",
  ],
  UNOBSERVED_RECIPIENT: [
    "No recipient activity was observed.",
    "No se observó actividad del destinatario.",
    "Aucune activité du destinataire observée.",
  ],
  CONTRACT_RECEIVER_REVIEW: [
    "Confirm the contract can receive tokens.",
    "Confirme que el contrato acepta tokens.",
    "Vérifiez que le contrat accepte les jetons.",
  ],
  MEMO_REQUIRED: [
    "The recipient requires a memo.",
    "El destinatario exige un memo.",
    "Le destinataire exige un mémo.",
  ],
  ACCOUNT_NOT_FOUND: [
    "The recipient account does not exist on this ledger.",
    "La cuenta del destinatario no existe en este registro.",
    "Le compte du destinataire n’existe pas sur ce registre.",
  ],
  NO_TRUST_LINE: [
    "The required trust line is missing.",
    "Falta la línea de confianza necesaria.",
    "La ligne de confiance requise est absente.",
  ],
  ASSET_TRUSTLINE_MISSING: [
    "The required trust line is missing.",
    "Falta la línea de confianza necesaria.",
    "La ligne de confiance requise est absente.",
  ],
  USDC_TRUSTLINE_MISSING: [
    "The required trust line is missing.",
    "Falta la línea de confianza necesaria.",
    "La ligne de confiance requise est absente.",
  ],
  NOT_AUTHORIZED_BY_ISSUER: [
    "The trust line lacks issuer authorization.",
    "El emisor no autorizó la línea de confianza.",
    "L’émetteur n’a pas autorisé la ligne de confiance.",
  ],
  ASSET_TRUSTLINE_NOT_AUTHORIZED: [
    "The trust line lacks issuer authorization.",
    "El emisor no autorizó la línea de confianza.",
    "L’émetteur n’a pas autorisé la ligne de confiance.",
  ],
  USDC_TRUSTLINE_NOT_AUTHORIZED: [
    "The trust line lacks issuer authorization.",
    "El emisor no autorizó la línea de confianza.",
    "L’émetteur n’a pas autorisé la ligne de confiance.",
  ],
  TRUSTLINE_EVIDENCE_INCOMPLETE: [
    "Trust line data is incomplete.",
    "Los datos de la línea de confianza están incompletos.",
    "Les données de la ligne de confiance sont incomplètes.",
  ],
  TRUST_LIMIT_TOO_LOW: [
    "The trust line has insufficient capacity.",
    "La línea de confianza no tiene capacidad suficiente.",
    "La capacité de la ligne de confiance est insuffisante.",
  ],
  INSUFFICIENT_TRUSTLINE_CAPACITY: [
    "The trust line has insufficient capacity.",
    "La línea de confianza no tiene capacidad suficiente.",
    "La capacité de la ligne de confiance est insuffisante.",
  ],
  ISSUER_GLOBAL_FREEZE: [
    "A global freeze is active.",
    "Hay una congelación global activa.",
    "Un gel global est actif.",
  ],
  FROZEN_BY_ISSUER: [
    "The issuer froze the trust line.",
    "El emisor congeló la línea de confianza.",
    "L’émetteur a gelé la ligne de confiance.",
  ],
  DEEP_FROZEN: [
    "The issuer froze the trust line.",
    "El emisor congeló la línea de confianza.",
    "L’émetteur a gelé la ligne de confiance.",
  ],
  DESTINATION_TAG_REQUIRED: [
    "A destination tag is required.",
    "Se exige una etiqueta de destino.",
    "Une balise de destination est requise.",
  ],
  SENDER_NOT_DEPOSIT_AUTHORIZED: [
    "The sender lacks deposit authorization.",
    "El remitente no está autorizado a depositar.",
    "L’expéditeur ne peut pas effectuer de dépôt.",
  ],
  DEPOSIT_AUTHORIZATION_NEEDS_REVIEW: [
    "Check deposit authorization.",
    "Revise la autorización de depósito.",
    "Vérifiez l’autorisation de dépôt.",
  ],
};
