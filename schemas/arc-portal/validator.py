#!/usr/bin/env python3
"""
ARC-META Validator

Validates objects against the frozen arc-meta-v1 schema.
"""

import json
import os
from pathlib import Path
from typing import Dict, Any, List, Tuple

# Try to import jsonschema, provide helpful error if missing
try:
    import jsonschema
except ImportError:
    print("ERROR: jsonschema library not found.")
    print("Install it with: pip3 install jsonschema")
    print("Or: python3 -m pip install jsonschema")
    exit(1)


class ARCValidator:
    """Validator for ARC-META v1.0.0 objects."""

    CANONICAL_HASH = "sha256:6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e"

    def __init__(self, schema_path=None):
        """Load the frozen schema."""
        if schema_path is None:
            # Look for schema in parent directory (assuming we're in arc-portal/)
            base_dir = Path(__file__).parent.parent
            schema_path = base_dir / "arc-meta-v1.json"
        
        with open(schema_path, 'r') as f:
            self.schema = json.load(f)

    def validate(self, obj: Dict[str, Any]) -> Tuple[bool, List[str]]:
        """
        Validate an object against arc-meta-v1 schema.

        Returns:
            (is_valid, errors) where errors is a list of validation messages
        """
        errors = []

        try:
            # Validate against JSON Schema
            jsonschema.validate(instance=obj, schema=self.schema)

            # Additional semantic validations
            errors.extend(self._validate_digests(obj))
            errors.extend(self._validate_signing(obj))
            errors.extend(self._validate_schema_reference(obj))

            if errors:
                return (False, errors)

            return (True, ["✅ Object is valid against arc-meta-v1.0.0"])

        except jsonschema.ValidationError as e:
            # Format the error nicely
            error_path = " → ".join(str(p) for p in e.path) if e.path else "root"
            errors.append(f"Schema validation failed at {error_path}: {e.message}")
            return (False, errors)

        except jsonschema.SchemaError as e:
            errors.append(f"Schema itself is invalid: {e.message}")
            return (False, errors)

    def _validate_digests(self, obj: Dict[str, Any]) -> List[str]:
        """Validate that digest fields follow correct format."""
        errors = []

        # Check that all digest fields are present and well-formed
        digest_fields = [
            ('asset', 'asset_digest'),
            ('source', 'source_digest'),
            ('transform', 'inputs_digest'),
            ('payload', 'payload_digest'),
            ('payload', 'schema_digest'),
            ('integrity', 'content_digest'),
        ]

        for parent, field in digest_fields:
            if parent in obj and field in obj[parent]:
                digest = obj[parent][field]
                if not digest.startswith('sha256:'):
                    errors.append(f"Warning: {parent}.{field} should start with 'sha256:'")
                elif len(digest) != 71:  # "sha256:" (7) + 64 hex chars
                    errors.append(f"Warning: {parent}.{field} should be 64 hex characters after 'sha256:'")

        return errors

    def _validate_signing(self, obj: Dict[str, Any]) -> List[str]:
        """Validate signing consistency."""
        errors = []

        if 'integrity' in obj and 'signing' in obj['integrity']:
            signing = obj['integrity']['signing']

            if signing.get('signed') is True:
                # If signed=true, must have signature, sig_alg, signed_at
                if not signing.get('signature'):
                    errors.append("Error: signing.signed is true but signature is missing")
                if not signing.get('sig_alg'):
                    errors.append("Error: signing.signed is true but sig_alg is missing")
                if not signing.get('signed_at'):
                    errors.append("Error: signing.signed is true but signed_at is missing")

            elif signing.get('signed') is False:
                # If signed=false, should not have signature
                if signing.get('signature'):
                    errors.append("Warning: signing.signed is false but signature is present")

        return errors

    def _validate_schema_reference(self, obj: Dict[str, Any]) -> List[str]:
        """Validate that payload.schema_digest matches the frozen schema."""
        errors = []

        if 'payload' in obj and 'schema_digest' in obj['payload']:
            schema_digest = obj['payload']['schema_digest']

            if schema_digest != self.CANONICAL_HASH:
                errors.append(
                    f"Warning: payload.schema_digest ({schema_digest}) "
                    f"does not match frozen arc-meta-v1 canonical hash ({self.CANONICAL_HASH}). "
                    "This object may have been created with a different schema version."
                )

        return errors

    def validate_file(self, file_path: str) -> Tuple[bool, List[str], Dict[str, Any]]:
        """
        Validate an ARC-META object from a file.

        Returns:
            (is_valid, errors, obj)
        """
        try:
            with open(file_path, 'r') as f:
                obj = json.load(f)

            is_valid, errors = self.validate(obj)
            return (is_valid, errors, obj)

        except json.JSONDecodeError as e:
            return (False, [f"JSON parsing error: {e.msg} at line {e.lineno}"], None)

        except FileNotFoundError:
            return (False, [f"File not found: {file_path}"], None)

        except Exception as e:
            return (False, [f"Unexpected error: {str(e)}"], None)


def main():
    """CLI interface for validator."""
    import sys

    if len(sys.argv) < 2:
        print("Usage: python validator.py <arc-meta-object.json>")
        sys.exit(1)

    file_path = sys.argv[1]

    validator = ARCValidator()
    is_valid, errors, obj = validator.validate_file(file_path)

    print("=" * 70)
    print("ARC-META VALIDATOR")
    print("=" * 70)
    print(f"File: {file_path}")
    print(f"Schema: arc-meta-v1.0.0")
    print(f"Canonical Hash: {validator.CANONICAL_HASH}")
    print()

    if is_valid:
        print("✅ VALIDATION PASSED")
    else:
        print("❌ VALIDATION FAILED")

    print()
    print("Messages:")
    for error in errors:
        print(f"  {error}")
    print()

    sys.exit(0 if is_valid else 1)


if __name__ == '__main__':
    main()
