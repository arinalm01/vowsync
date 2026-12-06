package auth

import (
	"errors"
	"fmt"

	"github.com/golang-jwt/jwt/v5"
)

type DownloadClaims struct {
	ProjectID string `json:"projectId"`
	Scope     string `json:"scope"`
	jwt.RegisteredClaims
}

func VerifyDownloadToken(tokenString string, secret string) (*DownloadClaims, error) {
	if tokenString == "" || secret == "" {
		return nil, errors.New("missing token or secret")
	}

	token, err := jwt.ParseWithClaims(
		tokenString,
		&DownloadClaims{},
		func(t *jwt.Token) (any, error) {
			if t.Method != jwt.SigningMethodHS256 {
				return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
			}
			return []byte(secret), nil
		},
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
	)
	if err != nil {
		return nil, err
	}

	claims, ok := token.Claims.(*DownloadClaims)
	if !ok || !token.Valid || claims.ProjectID == "" {
		return nil, errors.New("invalid token claims")
	}
	if claims.Scope != "raw" && claims.Scope != "all" {
		return nil, errors.New("invalid scope")
	}
	return claims, nil
}
